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
