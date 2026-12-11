const isSupportedPushHost = (hostname: string) => (
  hostname === "fcm.googleapis.com"
  || hostname === "updates.push.services.mozilla.com"
  || hostname === "push.services.mozilla.com"
  || hostname === "push.apple.com"
  || hostname.endsWith(".push.apple.com")
  || hostname.endsWith(".notify.windows.com")
);

export const isAllowedBrowserPushEndpoint = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048 || value.includes("#")) return false;

  try {
    const endpoint = new URL(value);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) return false;
    if (endpoint.port && endpoint.port !== "443") return false;

    const authority = value.slice("https://".length).split(/[/?#]/, 1)[0];
    const explicitPort = /:\d+$/.exec(authority)?.[0];
    if (explicitPort && explicitPort !== ":443") return false;

    return isSupportedPushHost(endpoint.hostname.toLowerCase());
  } catch {
    return false;
  }
};
