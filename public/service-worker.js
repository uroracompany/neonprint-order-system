importScripts("/push-url.js");

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() || "Tienes una actualización." };
  }

  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    if (clients.some((client) => client.focused)) return undefined;

    return self.registration.showNotification(payload.title || "NeonPrint RD", {
      body: payload.body || "Tienes una actualización.",
      icon: "/favicon-180.png",
      badge: "/favicon-48.png",
      tag: payload.tag || (payload.notificationId ? `neonprint-${payload.notificationId}` : undefined),
      data: {
        url: payload.url || "/",
        notificationId: payload.notificationId || null,
      },
    });
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = self.resolveNeonPrintPushUrl(event.notification.data?.url);
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) return existing.focus().then(() => existing.navigate(destination));
    return self.clients.openWindow(destination);
  }));
});

// The browser can renew or drop a push subscription on its own. Subscribe again with the same options and tell any open
// NeonPrint window, which saves the new device on the server (useBrowserPush). With no window open, the app saves it the
// next time it is opened.
self.addEventListener("pushsubscriptionchange", (event) => {
  const options = event.oldSubscription?.options;
  event.waitUntil((async () => {
    try {
      if (!event.newSubscription && options?.applicationServerKey) {
        await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: options.applicationServerKey,
        });
      }
    } catch {
      // Permission may be gone; the app shows that state when it is opened.
    }
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    clients.forEach((client) => client.postMessage({ type: "neonprint:push-subscription-changed" }));
  })());
});
