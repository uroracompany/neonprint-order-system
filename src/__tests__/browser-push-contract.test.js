import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { isAllowedBrowserPushEndpoint } from "../../supabase/functions/browser-push/push-endpoint.ts";

const read = (path) => readFileSync(resolve(path), "utf8");

const createWorkerHarness = (windowClients = []) => {
  const handlers = {};
  const origin = "https://neonprint.example";
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const clients = {
    matchAll: vi.fn().mockResolvedValue(windowClients),
    openWindow: vi.fn().mockResolvedValue(null),
  };
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler; },
    clients,
    location: { origin },
    registration: { showNotification },
    resolveNeonPrintPushUrl: (url) => new URL(url, origin).toString(),
  };

  runInNewContext(read("public/service-worker.js"), { self, importScripts: vi.fn(), URL });
  return { handlers, clients, self, showNotification };
};

const dispatchPush = async (handlers, payload) => {
  let completion;
  handlers.push({
    data: { json: () => payload },
    waitUntil: (promise) => { completion = promise; },
  });
  await completion;
};

const dispatchNotificationClick = async (handlers, notification) => {
  let completion;
  handlers.notificationclick({
    notification: { ...notification, close: vi.fn() },
    waitUntil: (promise) => { completion = promise; },
  });
  await completion;
};

describe("browser push delivery contract", () => {
  const migration = read("supabase/migrations/20261204175028_designer_operational_edits_and_browser_push.sql");
  const edgeFunction = read("supabase/functions/browser-push/index.ts");
  const worker = read("public/service-worker.js");
  const pushUrl = read("public/push-url.js");
  const hook = read("src/hooks/useBrowserPush.js");

  it("scopes browser subscriptions to their authenticated owner and isolates the delivery queue", () => {
    expect(migration).toContain("alter table public.push_subscriptions enable row level security");
    ["select_own", "insert_own", "update_own", "delete_own"].forEach((name) => {
      const policy = migration.match(new RegExp(`create policy push_subscriptions_${name}[\\s\\S]*?;`, "i"))?.[0] || "";
      expect(policy).toContain("user_id = (select auth.uid())");
      expect(policy).toMatch(/exists\s*\(\s*select 1 from public\.profiles/i);
      expect(policy).toContain("employment_status");
      expect(policy).toContain("deleted_at is null");
    });
    expect(migration).toContain("private.push_delivery_jobs");
    expect(migration).toContain("unique (notification_id, subscription_id)");
    expect(migration).toContain("after insert on public.notifications");
    expect(migration).toContain("s.user_id = new.user_id and s.enabled");
  });

  it("delivers the branded message from the server and retries without exposing secrets", () => {
    expect(edgeFunction).toContain('.from("notifications")');
    expect(edgeFunction).toContain('from "./push-payload.ts"');
    expect(edgeFunction).toContain("buildPushPayload(notification, roleByUser.get(notification.user_id), job.message)");
    expect(edgeFunction).toContain('.from("profiles").select("id, role")');
    expect(edgeFunction).toContain("notificationId: job.notification_id");
    expect(edgeFunction).toContain("BROWSER_PUSH_DISPATCH_TOKEN");
    expect(edgeFunction).toContain("VAPID_PRIVATE_KEY");
    expect(edgeFunction).toContain('statusCode === 404 || statusCode === 410 ? "expired" : "retry"');
    expect(edgeFunction).not.toContain("console.log(job.endpoint");
    expect(migration).toContain("browser_push_dispatch_token");
    expect(migration).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("accepts only supported browser push services and rejects unsafe endpoint targets", () => {
    expect(migration).toMatch(/constraint push_subscriptions_endpoint_allowed check \([\s\S]*length\(endpoint\) <= 2048/i);
    expect(migration).toContain("fcm\\.googleapis\\.com");
    expect(migration).toContain("push\\.services\\.mozilla\\.com");
    expect(migration).toContain("push\\.apple\\.com");
    expect(migration).toContain("notify\\.windows\\.com");
    [
      "https://fcm.googleapis.com/fcm/send/token",
      "https://updates.push.services.mozilla.com/wpush/v2/token",
      "https://push.services.mozilla.com/wpush/v2/token",
      "https://push.apple.com/3/device/token",
      "https://web.push.apple.com/3/device/token",
      "https://wns2.notify.windows.com/?token=opaque",
      "https://fcm.googleapis.com:443/fcm/send/token",
    ].forEach((endpoint) => expect(isAllowedBrowserPushEndpoint(endpoint)).toBe(true));

    [
      "https://attacker.example/push",
      "http://fcm.googleapis.com/fcm/send/token",
      "https://127.0.0.1/push",
      "https://10.0.0.4/push",
      "https://[::1]/push",
      "https://fcm.googleapis.com:8443/fcm/send/token",
      "https://user:password@fcm.googleapis.com/fcm/send/token",
      `https://fcm.googleapis.com/${"x".repeat(2048)}`,
    ].forEach((endpoint) => expect(isAllowedBrowserPushEndpoint(endpoint)).toBe(false));
  });

  it("falls back to the app origin when a push payload requests an external URL", () => {
    const origin = "https://neonprint.example";
    const workerScope = { location: { origin } };
    runInNewContext(pushUrl, { self: workerScope, URL });

    expect(workerScope.resolveNeonPrintPushUrl("https://attacker.example/path")).toBe(`${origin}/`);
    expect(workerScope.resolveNeonPrintPushUrl("/orders/123?tab=design")).toBe(`${origin}/orders/123?tab=design`);
    expect(worker).toContain("self.resolveNeonPrintPushUrl(event.notification.data?.url)");
  });

  it("enqueues and claims jobs only while the recipient profile is active", () => {
    expect(migration).toMatch(/from public\.push_subscriptions s\s+join public\.profiles p on p\.id = s\.user_id\s+and coalesce\(p\.employment_status, true\) and p\.deleted_at is null/i);
    expect(migration).toMatch(/join public\.profiles p on p\.id = n\.user_id\s+and coalesce\(p\.employment_status, true\) and p\.deleted_at is null/i);
  });

  it("validates delivery dates using the Asuncion business date across UTC midnight", () => {
    expect(migration).toMatch(/v_delivery_date < \(now\(\) at time zone 'America\/Asuncion'\)::date/);

    const utcBoundaryInstant = new Date("2026-12-05T01:00:00.000Z");
    const localParts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Asuncion",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(utcBoundaryInstant).map(({ type, value }) => [type, value]));
    const localToday = `${localParts.year}-${localParts.month}-${localParts.day}`;
    const utcToday = utcBoundaryInstant.toISOString().slice(0, 10);
    const isRejectedAsPast = (deliveryDate, businessToday) => deliveryDate < businessToday;

    expect(utcToday).toBe("2026-12-05");
    expect(localToday).toBe("2026-12-04");
    expect(isRejectedAsPast(localToday, localToday)).toBe(false);
    expect(isRejectedAsPast("2026-12-03", localToday)).toBe(true);
  });

  it("keeps browser permission opt-in user-driven and handles clicks in the worker", () => {
    expect(hook).toContain('storedPreference !== "false"');
    expect(hook).toContain("Notification.requestPermission()");
    expect(hook).toContain("Notification.permission !== \"granted\"");
    expect(worker).toContain('self.addEventListener("push"');
    expect(worker).toContain('self.addEventListener("notificationclick"');
    expect(worker).toMatch(/showNotification\(\s*payload\.title\s*\|\|\s*["']NeonPrint RD["']\s*,\s*\{/);
    expect(worker).toContain("tag: payload.tag || (payload.notificationId");
    expect(worker).toContain("notificationId: payload.notificationId");
    expect(worker).toContain("payload.body");
    expect(worker).toMatch(/existing\.focus\(\)/);
    expect(worker).toMatch(/self\.clients\.openWindow\(destination\)/);
  });

  it("avoids an OS popup when a focused NeonPrint page can show the in-app notification", async () => {
    const focusedClient = { focused: true, visibilityState: "visible" };
    const harness = createWorkerHarness([focusedClient]);

    await dispatchPush(harness.handlers, {
      title: "Nueva orden para diseño",
      body: "Se te ha asignado una nueva orden.",
      notificationId: "notification-1",
      url: "/designer?orderId=order-1",
    });

    expect(harness.clients.matchAll).toHaveBeenCalledWith({ type: "window", includeUncontrolled: true });
    expect(harness.showNotification).not.toHaveBeenCalled();
  });

  it("shows the original notification copy and internal order target when no page is focused", async () => {
    const harness = createWorkerHarness([{ focused: false, visibilityState: "hidden" }]);
    const payload = {
      title: "Orden devuelta desde cotización",
      body: "La orden requiere revisión.",
      notificationId: "notification-2",
      url: "/designer?orderId=order-2",
    };

    await dispatchPush(harness.handlers, payload);

    expect(harness.showNotification).toHaveBeenCalledWith(payload.title, expect.objectContaining({
      body: payload.body,
      data: expect.objectContaining({ url: payload.url }),
    }));
    expect(harness.showNotification.mock.calls[0][1]).not.toHaveProperty("silent");
  });

  it("subscribes again when the browser renews the push subscription and tells open windows", async () => {
    const client = { url: "https://neonprint.example/designer", postMessage: vi.fn() };
    const harness = createWorkerHarness([client]);
    const subscribe = vi.fn().mockResolvedValue({});
    harness.self.registration.pushManager = { subscribe };
    let completion;
    harness.handlers.pushsubscriptionchange({
      oldSubscription: { options: { applicationServerKey: "server-key" } },
      newSubscription: null,
      waitUntil: (promise) => { completion = promise; },
    });
    await completion;

    expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: "server-key" });
    expect(client.postMessage).toHaveBeenCalledWith({ type: "neonprint:push-subscription-changed" });
  });

  it("focuses and navigates an existing same-origin window when a notification is clicked", async () => {
    const client = {
      url: "https://neonprint.example/designer",
      focus: vi.fn().mockResolvedValue(undefined),
      navigate: vi.fn().mockResolvedValue(undefined),
    };
    const harness = createWorkerHarness([client]);
    const target = "/designer?orderId=order-42";

    await dispatchNotificationClick(harness.handlers, { data: { url: target } });

    expect(client.focus).toHaveBeenCalledOnce();
    expect(client.navigate).toHaveBeenCalledWith(`https://neonprint.example${target}`);
    expect(harness.clients.openWindow).not.toHaveBeenCalled();
  });

  it("opens the requested order target when no window exists for a notification click", async () => {
    const harness = createWorkerHarness([]);
    const target = "/designer?orderId=order-43";

    await dispatchNotificationClick(harness.handlers, { data: { url: target } });

    expect(harness.clients.openWindow).toHaveBeenCalledWith(`https://neonprint.example${target}`);
  });

  it("opens a notification order target from the protected designer page", () => {
    const designerPage = read("src/pages/page-designer.jsx");
    expect(designerPage).toContain("useSearchParams");
    expect(designerPage).toContain('searchParams.get("orderId")');
    expect(designerPage).toContain("setSearchParams");
    expect(designerPage).toContain("handleViewOrder");
  });
});
