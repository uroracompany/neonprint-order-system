import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { PostgrestClient } from "@supabase/postgrest-js";
import {
  NETWORK_UNAVAILABLE_CODE,
  NETWORK_UNAVAILABLE_MESSAGE,
  SESSION_EXPIRED_CODE,
  SESSION_EXPIRED_MESSAGE,
  __resetServerReachabilityForTests,
  createResilientFetch,
  getServerReachable,
} from "../utils/resilientFetch";
import { toUserMessage } from "../utils/userFacingError";
import ConnectionStatusBanner from "../components/ConnectionStatusBanner";

const REST_URL = "https://example.supabase.co/rest/v1/rpc/delivery_mark_order_delivered";
const STORAGE_URL = "https://example.supabase.co/storage/v1/object/order-docs/a.pdf";
const AUTH_URL = "https://example.supabase.co/auth/v1/token?grant_type=refresh_token";

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});
const jwtExpired = () => json(401, { code: "PGRST303", message: "JWT expired", details: null, hint: null });
const failedToFetch = () => Promise.reject(new TypeError("Failed to fetch"));

const build = (overrides = {}) => {
  const options = {
    baseFetch: vi.fn(),
    refreshAccessToken: vi.fn(async () => "fresh-token"),
    onSessionExpired: vi.fn(async () => undefined),
    ...overrides,
  };
  return { ...options, fetch: createResilientFetch(options) };
};

afterEach(() => {
  __resetServerReachabilityForTests();
  vi.restoreAllMocks();
});

describe("resilientFetch", () => {
  it("leaves auth requests untouched, including their network errors", async () => {
    const { fetch, baseFetch } = build();
    baseFetch.mockImplementationOnce(failedToFetch);
    await expect(fetch(AUTH_URL, {})).rejects.toThrow("Failed to fetch");
    expect(getServerReachable()).toBe(true);
  });

  it("turns a Data API network failure into a readable 503 and marks the server unreachable", async () => {
    const { fetch, baseFetch } = build();
    baseFetch.mockImplementationOnce(failedToFetch);

    const response = await fetch(REST_URL, { method: "POST" });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: NETWORK_UNAVAILABLE_CODE, message: NETWORK_UNAVAILABLE_MESSAGE });
    expect(getServerReachable()).toBe(false);

    baseFetch.mockResolvedValueOnce(json(200, []));
    await fetch(REST_URL, {});
    expect(getServerReachable()).toBe(true);
  });

  it("translates Storage network failures too", async () => {
    const { fetch, baseFetch } = build();
    baseFetch.mockImplementationOnce(failedToFetch);
    const response = await fetch(STORAGE_URL, {});
    expect(response.status).toBe(503);
    expect((await response.json()).message).toBe(NETWORK_UNAVAILABLE_MESSAGE);
  });

  it("rethrows aborted requests", async () => {
    const { fetch, baseFetch } = build();
    baseFetch.mockRejectedValueOnce(Object.assign(new Error("aborted"), { name: "AbortError" }));
    await expect(fetch(REST_URL, {})).rejects.toMatchObject({ name: "AbortError" });
  });

  it("refreshes an expired access token once and retries with the new one", async () => {
    const { fetch, baseFetch, refreshAccessToken, onSessionExpired } = build();
    baseFetch.mockResolvedValueOnce(jwtExpired()).mockResolvedValueOnce(json(200, { ok: true }));

    const response = await fetch(REST_URL, { method: "POST", body: "{}", headers: { Authorization: "Bearer old-token" } });

    expect(response.status).toBe(200);
    expect(refreshAccessToken).toHaveBeenCalledWith("old-token");
    expect(baseFetch).toHaveBeenCalledTimes(2);
    const retryInit = baseFetch.mock.calls[1][1];
    expect(new Headers(retryInit.headers).get("Authorization")).toBe("Bearer fresh-token");
    expect(retryInit.body).toBe("{}");
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it("signs out with the expired-session notice when the session cannot be refreshed", async () => {
    const { fetch, baseFetch, onSessionExpired } = build({
      refreshAccessToken: vi.fn(async () => { throw Object.assign(new Error("Invalid Refresh Token"), { name: "AuthApiError" }); }),
    });
    baseFetch.mockResolvedValueOnce(jwtExpired());

    const response = await fetch(REST_URL, { headers: { Authorization: "Bearer old-token" } });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: SESSION_EXPIRED_CODE, message: SESSION_EXPIRED_MESSAGE });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(baseFetch).toHaveBeenCalledTimes(1);
  });

  it("does not sign out when the refresh itself fails for lack of network", async () => {
    const { fetch, baseFetch, onSessionExpired } = build({
      refreshAccessToken: vi.fn(async () => { throw new TypeError("Failed to fetch"); }),
    });
    baseFetch.mockResolvedValueOnce(jwtExpired());

    const response = await fetch(REST_URL, {});

    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe(NETWORK_UNAVAILABLE_CODE);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it("returns other 401 responses untouched", async () => {
    const { fetch, baseFetch, refreshAccessToken } = build();
    baseFetch.mockResolvedValueOnce(json(401, { code: "42501", message: "permission denied" }));
    const response = await fetch(REST_URL, {});
    expect(response.status).toBe(401);
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it("gives screens the readable message through the real Data API client", async () => {
    const { fetch, baseFetch } = build();
    baseFetch.mockImplementation(failedToFetch);
    const client = new PostgrestClient("https://example.supabase.co/rest/v1", { fetch });

    const { error } = await client.rpc("delivery_mark_order_delivered", { p_order_id: "x" });

    expect(error.message).toBe(NETWORK_UNAVAILABLE_MESSAGE);
    expect(error.code).toBe(NETWORK_UNAVAILABLE_CODE);
    expect(toUserMessage(error)).toMatchObject({ message: NETWORK_UNAVAILABLE_MESSAGE, technical: false });
  });

  it("gives screens the expired-session message through the real Data API client", async () => {
    const { fetch, baseFetch } = build({ refreshAccessToken: vi.fn(async () => null) });
    baseFetch.mockResolvedValue(jwtExpired());
    const client = new PostgrestClient("https://example.supabase.co/rest/v1", { fetch });

    const { error } = await client.from("orders").select("id");

    expect(error.message).toBe(SESSION_EXPIRED_MESSAGE);
    expect(toUserMessage(error, undefined, { context: "test" })).toMatchObject({ message: SESSION_EXPIRED_MESSAGE, technical: false });
  });
});

describe("ConnectionStatusBanner", () => {
  it("is hidden while online and shown when the browser goes offline or the server is unreachable", async () => {
    const onLine = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    render(<ConnectionStatusBanner />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    onLine.mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(screen.getByRole("status")).toHaveTextContent("Sin conexión con el servidor.");

    onLine.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const { fetch, baseFetch } = build();
    baseFetch.mockImplementationOnce(failedToFetch);
    await act(async () => { await fetch(REST_URL, {}); });
    expect(screen.getByRole("status")).toHaveTextContent("los cambios no se guardarán");

    baseFetch.mockResolvedValueOnce(json(200, []));
    await act(async () => { await fetch(REST_URL, {}); });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
