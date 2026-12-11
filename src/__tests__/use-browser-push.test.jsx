import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import useBrowserPush from "../hooks/useBrowserPush";

const authState = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
}));

vi.mock("../../supabaseClient", () => ({ supabase: { auth: authState } }));

const userId = "11111111-1111-4111-8111-111111111111";
const subscription = {
  endpoint: "https://push.example.test/subscription/device-a",
  toJSON: () => ({ endpoint: "https://push.example.test/subscription/device-a", keys: { p256dh: "public-key", auth: "auth-key" } }),
  unsubscribe: vi.fn().mockResolvedValue(true),
};

const registration = {
  pushManager: {
    getSubscription: vi.fn(),
    subscribe: vi.fn(),
  },
};

class MockNotification {}

const configureBrowser = ({ permission = "default", secure = true, supported = true, existingSubscription = null } = {}) => {
  MockNotification.permission = permission;
  MockNotification.requestPermission = vi.fn().mockResolvedValue("granted");
  if (supported) {
    Object.defineProperty(window, "Notification", { configurable: true, value: MockNotification });
    Object.defineProperty(window, "PushManager", { configurable: true, value: class PushManager {} });
  } else {
    Reflect.deleteProperty(window, "Notification");
    Reflect.deleteProperty(window, "PushManager");
  }
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: secure });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn().mockResolvedValue(registration),
      getRegistration: vi.fn().mockResolvedValue(registration),
    },
  });
  registration.pushManager.getSubscription.mockResolvedValue(existingSubscription);
  registration.pushManager.subscribe.mockResolvedValue(subscription);
};

describe("useBrowserPush", () => {
  beforeEach(() => {
    localStorage.clear();
    authState.getSession.mockResolvedValue({ data: { session: { access_token: "user-jwt" } }, error: null });
    authState.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ publicKey: "bmVvbnByaW50LXB1YmxpYy1rZXk" }),
    }));
    subscription.unsubscribe.mockResolvedValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("defaults the preference on without prompting until the user invokes enable", async () => {
    configureBrowser({ permission: "default" });
    const { result } = renderHook(() => useBrowserPush(userId));
    await waitFor(() => expect(result.current.pushLoading).toBe(false));
    expect(result.current.pushEnabled).toBe(true);
    expect(result.current.pushState).toBe("permission-needed");
    expect(MockNotification.requestPermission).not.toHaveBeenCalled();

    await act(async () => { await result.current.enablePush(); });
    expect(MockNotification.requestPermission).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.pushState).toBe("active"));
    expect(navigator.serviceWorker.register).toHaveBeenCalledWith("/service-worker.js");
  });

  it("restores or creates a subscription automatically after permission was granted", async () => {
    configureBrowser({ permission: "granted" });
    const { result } = renderHook(() => useBrowserPush(userId));
    await waitFor(() => expect(result.current.pushState).toBe("active"));
    expect(MockNotification.requestPermission).not.toHaveBeenCalled();
    expect(registration.pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringContaining("/subscribe"), expect.objectContaining({ method: "POST" }));
  });

  it("shows denied permission without repeatedly asking the browser", async () => {
    configureBrowser({ permission: "denied" });
    const { result } = renderHook(() => useBrowserPush(userId));
    await waitFor(() => expect(result.current.pushLoading).toBe(false));
    expect(result.current.pushState).toBe("denied");
    expect(MockNotification.requestPermission).not.toHaveBeenCalled();
  });

  it("reports unsupported browsers without registering a worker", async () => {
    configureBrowser({ secure: false, supported: false });
    const { result } = renderHook(() => useBrowserPush(userId));
    expect(result.current.pushState).toBe("unsupported");
    expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
  });

  it("unsubscribes the active device and stores its disabled preference", async () => {
    configureBrowser({ permission: "granted", existingSubscription: subscription });
    const { result } = renderHook(() => useBrowserPush(userId));
    await waitFor(() => expect(result.current.pushState).toBe("active"));
    await act(async () => { await result.current.disablePush(); });
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(`neonprint:web-push-enabled:${userId}`)).toBe("false");
    expect(result.current.pushState).toBe("disabled");
  });
});
