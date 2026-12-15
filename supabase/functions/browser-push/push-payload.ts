// Pure builder of the Web Push payload (no Deno/network access, unit-testable from vitest).
// Title/body come from the notification row (already Spanish and free of amounts/contact data); the deep link is the
// recipient's own page, never a URL taken from metadata (so a crafted notification cannot redirect the click).

export type PushNotificationInput = {
  id?: string | null;
  title?: string | null;
  message?: string | null;
  order_id?: string | null;
  metadata?: { event_kind?: string | null } | null;
};

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  notificationId: string | null;
};

const ROLE_ROUTES: Record<string, string> = {
  designer: "/designer",
  quote: "/quote",
  digital_producer: "/production",
  dtf_producer: "/production",
  ploteo_producer: "/production",
  delivery: "/delivery",
  seller: "/page-seller",
};

const FALLBACK_TITLE = "NeonPrint RD";
const FALLBACK_BODY = "Tienes una actualización.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

export const buildPushUrl = (role: string | null | undefined, orderId: string | null | undefined): string => {
  const route = role ? ROLE_ROUTES[role] : undefined;
  if (!route) return "/";
  return orderId && UUID.test(orderId) ? `${route}?orderId=${encodeURIComponent(orderId)}` : route;
};

export const buildPushPayload = (
  notification: PushNotificationInput,
  recipientRole?: string | null,
  fallbackMessage?: string | null,
): PushPayload => {
  const eventKind = clean(notification.metadata?.event_kind, 60) || "update";
  const orderId = notification.order_id || null;
  return {
    title: clean(notification.title, 80) || FALLBACK_TITLE,
    body: clean(notification.message, 180) || clean(fallbackMessage, 180) || FALLBACK_BODY,
    url: buildPushUrl(recipientRole, orderId),
    // Same order + kind collapses into one visible notification instead of stacking.
    tag: `neonprint:${orderId || "general"}:${eventKind}`,
    notificationId: notification.id || null,
  };
};
