import { useCallback, useEffect, useRef, useState } from "react";
import { isTechnicalMessage } from "../utils/userFacingError";
import { supabase } from "../../supabaseClient";

const EDGE_PATH = "/functions/v1/browser-push";
// Owner decision 2026-12-16: once alerts are on they must stay on. The device is registered again when the app comes
// back to the screen (at most every REFRESH_MIN_GAP_MS), every REFRESH_INTERVAL_MS while it stays open, and right away
// when the service worker reports that the browser renewed the subscription. That restores a device the server dropped
// as expired or a subscription the browser rotated, without asking the user again.
const REFRESH_MIN_GAP_MS = 10 * 60 * 1000;
const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const PUSH_SUBSCRIPTION_CHANGED_MESSAGE = "neonprint:push-subscription-changed";
const preferenceKey = (userId) => `neonprint:web-push-enabled:${userId}`;
const isPushSupported = () => (
  typeof window !== "undefined"
  && window.isSecureContext
  && "Notification" in window
  && "serviceWorker" in navigator
  && "PushManager" in window
);

// Says which requirement is missing, so "not supported" can be told apart on a given browser/profile.
export const describePushUnsupportedReason = () => {
  if (typeof window === "undefined") return "";
  const missing = [];
  if (!window.isSecureContext) missing.push(`la página no es un contexto seguro (${window.location.origin}; usa http://localhost o https)`);
  if (!("Notification" in window)) missing.push("falta Notification");
  if (!("serviceWorker" in navigator)) missing.push("falta serviceWorker");
  if (!("PushManager" in window)) missing.push("falta PushManager");
  return missing.length ? `Motivo: ${missing.join("; ")}.` : "";
};

const PUSH_PREPARE_FAILURE_MESSAGE =
  "No se pudieron preparar las notificaciones en este dispositivo. Recarga la página; si sigue igual, avisa a soporte.";

// Browser push failures (DOMException, TypeError) come in English and technical; only this hook's
// own Spanish errors are shown as they are (F5-01).
export const toPushErrorMessage = (error, fallback) => {
  const message = typeof error?.message === "string" ? error.message : "";
  const isOwnMessage = error instanceof Error && error.name === "Error" && message && !isTechnicalMessage(message);
  return isOwnMessage ? message : fallback;
};

const encodeApplicationServerKey = (key) => {
  const normalized = key.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

const getEdgeConfig = async () => {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!baseUrl || !anonKey) throw new Error("El servicio de notificaciones no está configurado.");
  const response = await fetch(`${baseUrl}${EDGE_PATH}/config`, { headers: { apikey: anonKey } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.publicKey) throw new Error(result.error || "No se pudo cargar la configuración de notificaciones.");
  return { baseUrl, anonKey, publicKey: result.publicKey };
};

const syncSubscription = async (subscription, action, session) => {
  const { baseUrl, anonKey } = await getEdgeConfig();
  const response = await fetch(`${baseUrl}${EDGE_PATH}/${action}`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ subscription: subscription?.toJSON?.() || subscription }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "No se pudo guardar la suscripción de este dispositivo.");
};

const getSession = async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Inicia sesión para activar las notificaciones.");
  return data.session;
};

export default function useBrowserPush(userId) {
  const [supported] = useState(isPushSupported);
  const [permission, setPermission] = useState(() => (isPushSupported() ? Notification.permission : "unsupported"));
  const [preferenceEnabled, setPreferenceEnabled] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState("");
  const sessionRef = useRef(null);
  const userIdRef = useRef(userId);
  const lastRefreshRef = useRef(0);

  userIdRef.current = userId;

  const registerWorker = useCallback(async () => {
    if (!supported) throw new Error("Este navegador o dispositivo no admite notificaciones push.");
    return navigator.serviceWorker.register("/service-worker.js");
  }, [supported]);

  const registerCurrentSubscription = useCallback(async ({ createIfMissing = false, permissionGranted = false } = {}) => {
    if (!userId || !supported || (!permissionGranted && Notification.permission !== "granted")) return false;
    const session = await getSession();
    sessionRef.current = session;
    const registration = await registerWorker();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription && createIfMissing) {
      const { publicKey } = await getEdgeConfig();
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: encodeApplicationServerKey(publicKey),
      });
    }
    if (!subscription) return false;
    await syncSubscription(subscription, "subscribe", session);
    setSubscribed(true);
    setPermission("granted");
    return true;
  }, [registerWorker, supported, userId]);

  useEffect(() => {
    let active = true;
    if (!userId) {
      setPreferenceEnabled(true);
      setSubscribed(false);
      setPermission(supported ? Notification.permission : "unsupported");
      setLoading(false);
      setError("");
      return undefined;
    }

    const storedPreference = localStorage.getItem(preferenceKey(userId));
    const shouldEnable = storedPreference !== "false";
    setPreferenceEnabled(shouldEnable);
    setSubscribed(false);
    setPermission(supported ? Notification.permission : "unsupported");
    setError("");
    setLoading(true);

    if (!supported || !shouldEnable) {
      setLoading(false);
      return undefined;
    }

    void registerWorker().then(async (registration) => {
      if (!active || Notification.permission !== "granted") return;
      const current = await registration.pushManager.getSubscription();
      if (!active) return;
      if (current) await registerCurrentSubscription();
      else await registerCurrentSubscription({ createIfMissing: true });
      lastRefreshRef.current = Date.now();
    }).catch((pushError) => {
      // Without permission push cannot work anyway; the panel already explains how to allow it.
      if (active && Notification.permission === "granted") {
        console.error("[browser-push] prepare failed", pushError);
        setError(toPushErrorMessage(pushError, PUSH_PREPARE_FAILURE_MESSAGE));
      }
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [registerCurrentSubscription, registerWorker, supported, userId]);

  // Keeps an enabled device registered over time (see REFRESH_MIN_GAP_MS).
  useEffect(() => {
    if (!userId || !supported || !preferenceEnabled) return undefined;
    let active = true;
    const refresh = async ({ force = false } = {}) => {
      // A permission revoked or reset by the browser is shown as it is; it cannot be granted again without the user.
      setPermission(Notification.permission);
      if (Notification.permission !== "granted") {
        setSubscribed(false);
        return;
      }
      if (!force && Date.now() - lastRefreshRef.current < REFRESH_MIN_GAP_MS) return;
      lastRefreshRef.current = Date.now();
      try {
        const ok = await registerCurrentSubscription({ createIfMissing: true });
        if (active && ok) setError("");
      } catch (refreshError) {
        // Silent: the next refresh retries; the panel keeps showing the last known state.
        console.warn("[browser-push] refresh failed", refreshError);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const handleWorkerMessage = (event) => {
      if (event?.data?.type === PUSH_SUBSCRIPTION_CHANGED_MESSAGE) void refresh({ force: true });
    };
    const interval = window.setInterval(() => { void refresh({ force: true }); }, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleVisibility);
    navigator.serviceWorker?.addEventListener?.("message", handleWorkerMessage);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleVisibility);
      navigator.serviceWorker?.removeEventListener?.("message", handleWorkerMessage);
    };
  }, [preferenceEnabled, registerCurrentSubscription, supported, userId]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.access_token) sessionRef.current = session;
      if (event !== "SIGNED_OUT") return;
      const previousUserId = userIdRef.current;
      const previousSession = sessionRef.current;
      window.setTimeout(async () => {
        try {
          const registration = await navigator.serviceWorker?.getRegistration("/");
          const current = await registration?.pushManager?.getSubscription();
          if (previousUserId && previousSession?.access_token && current) {
            await syncSubscription(current, "unsubscribe", previousSession);
          }
          await current?.unsubscribe();
        } catch {
          // The browser can revoke permission while the app is signing out.
        } finally {
          sessionRef.current = null;
        }
      }, 0);
    });
    return () => subscription.unsubscribe();
  }, []);

  const enable = useCallback(async () => {
    if (!userId) return { ok: false, message: "Inicia sesión para activar las notificaciones." };
    if (!supported) return { ok: false, message: "Este navegador o dispositivo no admite notificaciones push." };
    setLoading(true);
    setError("");
    try {
      const nextPermission = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
      setPermission(nextPermission);
      if (nextPermission !== "granted") {
        const message = nextPermission === "denied"
          ? "El permiso está bloqueado. Actívalo desde la configuración del navegador o del dispositivo."
          : "No se concedió el permiso de notificaciones.";
        setError(message);
        return { ok: false, message };
      }
      const active = await registerCurrentSubscription({ createIfMissing: true, permissionGranted: true });
      if (!active) throw new Error("No se pudo registrar este dispositivo para recibir notificaciones.");
      localStorage.setItem(preferenceKey(userId), "true");
      setPreferenceEnabled(true);
      lastRefreshRef.current = Date.now();
      return { ok: true };
    } catch (pushError) {
      console.error("[browser-push] enable failed", pushError);
      const message = toPushErrorMessage(pushError, "No se pudieron activar las notificaciones en este dispositivo. Recarga la página e inténtalo de nuevo.");
      setError(message);
      return { ok: false, message };
    } finally {
      setLoading(false);
    }
  }, [registerCurrentSubscription, supported, userId]);

  const disable = useCallback(async () => {
    if (!userId || !supported) return { ok: false, message: "No se pudo desactivar este dispositivo." };
    setLoading(true);
    setError("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await syncSubscription(subscription, "unsubscribe", await getSession());
        await subscription.unsubscribe();
      }
      localStorage.setItem(preferenceKey(userId), "false");
      setPreferenceEnabled(false);
      setSubscribed(false);
      return { ok: true };
    } catch (pushError) {
      console.error("[browser-push] disable failed", pushError);
      const message = toPushErrorMessage(pushError, "No se pudo desactivar este dispositivo.");
      setError(message);
      return { ok: false, message };
    } finally {
      setLoading(false);
    }
  }, [supported, userId]);

  const pushState = !supported
    ? "unsupported"
    : permission === "denied"
      ? "denied"
      : subscribed && permission === "granted"
        ? "active"
        : preferenceEnabled
          ? "permission-needed"
          : "disabled";

  return {
    pushSupported: supported,
    pushPermission: permission,
    pushState,
    pushEnabled: preferenceEnabled,
    pushSubscribed: subscribed,
    pushLoading: loading,
    pushError: error,
    enablePush: enable,
    disablePush: disable,
  };
}
