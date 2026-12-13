import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";
import webPush from "npm:web-push@3.6.7";
import { isAllowedBrowserPushEndpoint } from "./push-endpoint.ts";

type PushSubscription = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (status: number, value: Record<string, unknown>) => new Response(JSON.stringify(value), {
  status,
  headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
});

const getEnvironment = () => ({
  url: Deno.env.get("SUPABASE_URL"),
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  publicKey: Deno.env.get("VAPID_PUBLIC_KEY"),
  privateKey: Deno.env.get("VAPID_PRIVATE_KEY"),
  subject: Deno.env.get("VAPID_SUBJECT"),
  dispatchToken: Deno.env.get("BROWSER_PUSH_DISPATCH_TOKEN"),
});

const constantTimeEqual = (left: string, right: string) => {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) mismatch |= a[index] ^ b[index];
  return mismatch === 0;
};

const getUserClient = (request: Request, url: string) => {
  const apiKey = request.headers.get("apikey");
  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!apiKey || !token) return null;
  return createClient(url, apiKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
};

const parseSubscription = (value: unknown): PushSubscription | null => {
  if (!value || typeof value !== "object") return null;
  const subscription = value as PushSubscription;
  if (!isAllowedBrowserPushEndpoint(subscription.endpoint)) return null;
  if (typeof subscription.keys?.p256dh !== "string" || typeof subscription.keys?.auth !== "string") return null;
  return subscription;
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  const env = getEnvironment();
  if (!env.url) return json(503, { error: "Push no está configurado." });

  const url = new URL(request.url);
  const action = url.searchParams.get("action") || url.pathname.split("/").filter(Boolean).at(-1);

  if (request.method === "GET" && action === "config") {
    if (!env.publicKey) return json(503, { error: "Push no está configurado." });
    return json(200, { publicKey: env.publicKey });
  }

  if (request.method === "POST" && (action === "subscribe" || action === "unsubscribe")) {
    const userClient = getUserClient(request, env.url);
    const token = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!userClient || !token) return json(401, { error: "Inicia sesión para administrar este dispositivo." });
    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user) return json(401, { error: "La sesión no es válida." });

    const body = await request.json().catch(() => ({}));
    const subscription = parseSubscription(body?.subscription);
    if (!subscription) return json(400, { error: "La suscripción del navegador no es válida." });

    if (action === "unsubscribe") {
      const { error } = await userClient.from("push_subscriptions").delete()
        .eq("user_id", user.id).eq("endpoint", subscription.endpoint);
      if (error) return json(500, { error: "No se pudo desactivar este dispositivo." });
      return json(200, { ok: true });
    }

    const { error } = await userClient.from("push_subscriptions").upsert({
      user_id: user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys!.p256dh,
      auth_key: subscription.keys!.auth,
      enabled: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: "endpoint" });
    if (error) return json(500, { error: "No se pudo guardar este dispositivo." });
    return json(200, { ok: true });
  }

  if (request.method === "POST" && (action === "dispatch" || action === "browser-push")) {
    const receivedToken = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!receivedToken || !env.dispatchToken || !constantTimeEqual(receivedToken, env.dispatchToken)) {
      return json(401, { error: "No autorizado." });
    }
    if (!env.serviceRoleKey || !env.publicKey || !env.privateKey || !env.subject) {
      return json(503, { error: "El servicio de entrega no está configurado." });
    }

    const serviceClient = createClient(env.url, env.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    webPush.setVapidDetails(env.subject, env.publicKey, env.privateKey);
    const { data: jobs, error: claimError } = await serviceClient.rpc("claim_browser_push_jobs", { p_batch_limit: 50 });
    if (claimError) return json(500, { error: "No se pudieron obtener los avisos pendientes." });

    const claimedJobs = jobs || [];
    const notificationIds = [...new Set(claimedJobs.map((job) => job.notification_id).filter(Boolean))];
    const { data: notificationRows, error: notificationError } = notificationIds.length
      ? await serviceClient.from("notifications")
        .select("id, title, message, order_id, metadata")
        .in("id", notificationIds)
      : { data: [], error: null };

    if (notificationError) {
      await Promise.all(claimedJobs.map((job) => serviceClient.rpc("finish_browser_push_job", {
        p_job_id: job.job_id,
        p_result: "retry",
      })));
      return json(500, { error: "No se pudieron cargar los datos de los avisos pendientes." });
    }

    const notificationsById = new Map((notificationRows || []).map((notification) => [notification.id, notification]));

    let sent = 0;
    let failed = 0;
    for (const job of claimedJobs) {
      const notification = notificationsById.get(job.notification_id);
      if (!notification) {
        await serviceClient.rpc("finish_browser_push_job", { p_job_id: job.job_id, p_result: "sent" });
        sent += 1;
        continue;
      }

      try {
        const eventKind = notification.metadata?.event_kind;
        const isDesignerOrderEvent = eventKind === "designer_assigned" || eventKind === "returned_to_designer";
        const orderUrl = isDesignerOrderEvent && notification.order_id
          ? `/designer?orderId=${encodeURIComponent(notification.order_id)}`
          : "/";
        await webPush.sendNotification({
          endpoint: job.endpoint,
          keys: { p256dh: job.p256dh, auth: job.auth_key },
        }, JSON.stringify({
          title: isDesignerOrderEvent ? notification.title || "NeonPrint RD" : "NeonPrint RD",
          body: isDesignerOrderEvent
            ? notification.message || job.message || "Tienes una actualización."
            : job.message || "Tienes una actualización.",
          url: orderUrl,
          notificationId: job.notification_id,
        }));
        await serviceClient.rpc("finish_browser_push_job", { p_job_id: job.job_id, p_result: "sent" });
        sent += 1;
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number })?.statusCode) || null;
        const result = statusCode === 404 || statusCode === 410 ? "expired" : "retry";
        await serviceClient.rpc("finish_browser_push_job", {
          p_job_id: job.job_id,
          p_result: result,
          p_error_code: statusCode,
        });
        failed += 1;
      }
    }
    return json(200, { ok: true, sent, failed });
  }

  return json(404, { error: "Ruta no encontrada." });
});
