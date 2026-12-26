import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoTrueClient } from "@supabase/auth-js";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc } }));

import { keepServerTime, syncServerTime } from "../services/serverTimeService";
import { getOrderFormValues, getDeliveryProblem } from "../utils/designerOrderForm";
import { getMinimumDeliveryDate, getStartOfToday, isDeliveryDateInPast } from "../utils/deliveryDate";
import { getOrderDeadlineState } from "../utils/orderDeadline";
import { createResilientFetch } from "../utils/resilientFetch";
import { formatToday, getNow, setServerTime } from "../utils/serverTime";

const REAL = Date.parse("2026-12-25T15:00:00Z");
const HOUR = 3_600_000;
// How wrong the clock of the computer is.
const CLOCKS = [["an hour ahead", HOUR], ["49 minutes behind", -49 * 60_000], ["three days ahead", 72 * HOUR], ["a year behind", -365 * 24 * HOUR]];

const setComputerClock = (time) => {
  vi.useFakeTimers({ toFake: ["Date", "performance", "setInterval", "clearInterval"] });
  vi.setSystemTime(time);
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockImplementation(async () => ({ data: new Date(REAL).toISOString(), error: null }));
});
afterEach(() => {
  setServerTime(null);
  vi.useRealTimers();
});

describe.each(CLOCKS)("with the clock of the computer %s", (_name, error) => {
  beforeEach(() => setComputerClock(REAL + error));

  it("takes today and the late orders from the server", async () => {
    await syncServerTime();
    expect(getNow().getTime()).toBe(REAL);
    expect(getMinimumDeliveryDate()).toBe("2026-12-25");
    expect(getStartOfToday().toISOString()).toBe("2026-12-25T04:00:00.000Z");
    expect(formatToday()).toBe("viernes, 25 de diciembre");
    expect(isDeliveryDateInPast("2026-12-25")).toBe(false);
    expect(isDeliveryDateInPast("2026-12-24")).toBe(true);
    expect(getDeliveryProblem({ ...getOrderFormValues(null), deliveryDate: "2026-12-25" }, null)).toBe("");
    expect(getOrderDeadlineState({ status: "in_Design", delivery_date: "2026-12-24" }).daysOverdue).toBe(1);
    vi.advanceTimersByTime(14 * HOUR);
    expect(getMinimumDeliveryDate()).toBe("2026-12-26");
  });

  it("keeps the session for the hour it lasts, without asking for another", async () => {
    const issued = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: REAL / 1000 + 3600, user: { id: "u" } };
    const baseFetch = vi.fn(async () => new Response(JSON.stringify(issued), { status: 200, headers: { "Content-Type": "application/json" } }));
    const stored = new Map();
    const auth = new GoTrueClient({
      url: "https://proyecto.example/auth/v1", autoRefreshToken: false, detectSessionInUrl: false, persistSession: true, storageKey: `k${error}`,
      storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) },
      fetch: createResilientFetch({ baseFetch, refreshAccessToken: vi.fn() }),
    });
    await auth.signInWithPassword({ email: "a@example.com", password: "x" });
    for (let i = 0; i < 5; i += 1) await auth.getSession();
    expect(baseFetch).toHaveBeenCalledOnce();
    vi.setSystemTime(REAL + error + 59 * 60_000);
    await auth.getSession();
    expect(baseFetch).toHaveBeenCalledTimes(2);
  });
});

describe("time of the server", () => {
  it("goes on with the last one known when it cannot be read, and with the computer's before that", async () => {
    setComputerClock(REAL - HOUR);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
    expect(await syncServerTime()).toBeNull();
    expect(getNow().getTime()).toBe(REAL - HOUR);
    await syncServerTime();
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
    await syncServerTime();
    expect(getNow().getTime()).toBe(REAL);
  });

  it("asks again now and then, and on coming back to the page, until it is stopped", () => {
    setComputerClock(REAL);
    const stop = keepServerTime();
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("get_server_time");
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(300_000);
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
    stop();
    vi.advanceTimersByTime(900_000);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
  });
});
