import { useCallback, useEffect, useRef, useState } from "react";
import useFlowTrackerRealtime from "./useFlowTrackerRealtime";

const POLL_MS = 60_000;
const MAX_RETRY_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

const INITIAL_STATE = {
  status: "loading", // loading | ready | not_found | error
  order: null,
  events: [],
  updatedAt: null,
  refreshing: true,
  refreshFailed: false,
  rateLimited: false,
};

const getRetryAfterMs = (response) => {
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : POLL_MS;
};

async function requestTracking(token, signal) {
  const response = await fetch("/api/tracking", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
    signal,
  });
  if (response.status === 404) return { type: "not_found" };
  if (response.status === 429) return { type: "rate_limited", retryMs: getRetryAfterMs(response) };
  if (!response.ok) return { type: "error" };
  const body = await response.json();
  if (!body?.order) return { type: "not_found" };
  return { type: "ready", order: body.order, events: Array.isArray(body.events) ? body.events : [] };
}

// Loads one tracking link and keeps it fresh. Mount it with key={token}: every
// link gets its own state, so an answer can never land on another order.
export default function usePublicTracking(token) {
  const [state, setState] = useState(INITIAL_STATE);
  const loadRef = useRef(null);

  useEffect(() => {
    let disposed = false;
    let timer = null;
    let controller = null;
    let changedWhileLoading = false;
    let blockedUntil = 0;
    let retryMs = POLL_MS;

    const schedule = (delay) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (document.hidden) schedule(POLL_MS);
        else void load();
      }, delay);
    };

    const applyResult = (result) => {
      if (result.type === "ready") {
        retryMs = POLL_MS;
        setState({ ...INITIAL_STATE, status: "ready", order: result.order, events: result.events, updatedAt: Date.now(), refreshing: false });
        return POLL_MS;
      }
      if (result.type === "not_found") {
        setState({ ...INITIAL_STATE, status: "not_found", refreshing: false });
        return MAX_RETRY_MS;
      }
      const rateLimited = result.type === "rate_limited";
      if (rateLimited) blockedUntil = Date.now() + result.retryMs;
      else retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
      // A failed refresh never hides an order the customer is already reading.
      setState((current) => ({
        ...current,
        status: current.order ? "ready" : "error",
        refreshing: false,
        refreshFailed: true,
        rateLimited,
      }));
      return rateLimited ? result.retryMs : retryMs;
    };

    const load = async () => {
      if (disposed) return;
      if (controller) return;
      const wait = blockedUntil - Date.now();
      if (wait > 0) {
        schedule(wait);
        return;
      }

      controller = new AbortController();
      changedWhileLoading = false;
      const { signal } = controller;
      const timeout = window.setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);
      let result;
      try {
        result = await requestTracking(token, signal);
      } catch {
        result = { type: "error" };
      }
      window.clearTimeout(timeout);
      controller = null;
      if (disposed) return;

      const nextDelay = applyResult(result);
      schedule(changedWhileLoading && result.type === "ready" ? 0 : nextDelay);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) void load();
    };

    loadRef.current = {
      refresh: load,
      onLiveChange: () => {
        if (controller) changedWhileLoading = true;
        else void load();
      },
    };
    void load();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      loadRef.current = null;
      window.clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [token]);

  const onLiveChange = useCallback(() => loadRef.current?.onLiveChange(), []);
  useFlowTrackerRealtime({ token, onChange: onLiveChange });

  const refresh = useCallback(() => {
    setState((current) => ({
      ...current,
      status: current.order ? current.status : "loading",
      refreshing: true,
    }));
    void loadRef.current?.refresh();
  }, []);

  return { ...state, refresh };
}
