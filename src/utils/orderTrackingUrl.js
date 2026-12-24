export const PUBLIC_TRACKING_ORIGIN = "https://neonprintrd.com";

// Local development works with staging orders, which do not exist in production,
// so its links open this same server. Every built version uses the public origin.
export function getTrackingOrigin({
  isDev = import.meta.env.DEV,
  mode = import.meta.env.MODE,
  localOrigin = globalThis.location?.origin,
} = {}) {
  return isDev && mode !== "test" && localOrigin ? localOrigin : PUBLIC_TRACKING_ORIGIN;
}

export function buildOrderTrackingUrl(token) {
  if (typeof token !== "string" || token.length === 0) return null;

  return `${getTrackingOrigin()}/track/${encodeURIComponent(token)}`;
}
