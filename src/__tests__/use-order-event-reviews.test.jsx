import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { __resetRealtimeCoordinatorForTests } from "../utils/realtimeCoordinator";

const { from, channel, removeChannel } = vi.hoisted(() => ({
  from: vi.fn(),
  channel: vi.fn(),
  removeChannel: vi.fn(),
}));

vi.mock("../../supabaseClient", () => ({
  supabase: { from, channel, removeChannel, realtime: { setAuth: async () => {} } },
}));

const deferred = () => {
  let resolve;
  const promise = new Promise((resolver) => { resolve = resolver; });
  return { promise, resolve };
};

describe("useOrderEventReviews", () => {
  let order;

  beforeEach(() => {
    vi.clearAllMocks();

    const query = {};
    query.select = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.in = vi.fn(() => query);
    query.is = vi.fn(() => query);
    order = vi.fn();
    query.order = order;
    from.mockReturnValue(query);

    channel.mockImplementation(() => {
      const realtimeChannel = {
        on: vi.fn(),
        subscribe: vi.fn(),
      };
      realtimeChannel.on.mockReturnValue(realtimeChannel);
      realtimeChannel.subscribe.mockReturnValue(realtimeChannel);
      return realtimeChannel;
    });
  });

  afterEach(() => {
    __resetRealtimeCoordinatorForTests();
    vi.useRealTimers();
  });

  it("ignores a pending review load from the previous authenticated user", async () => {
    const staleLoad = deferred();
    order
      .mockImplementationOnce(() => staleLoad.promise)
      .mockResolvedValueOnce({ data: [], error: null });

    const { result, rerender } = renderHook(({ userId }) => useOrderEventReviews(userId), {
      initialProps: { userId: "user-1" },
    });

    await waitFor(() => expect(order).toHaveBeenCalledTimes(1));
    rerender({ userId: "user-2" });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.pendingCount).toBe(0);

    await act(async () => {
      staleLoad.resolve({
        data: [{
          id: "stale-review",
          order_id: "order-1",
          event_key: "admin_intervention",
          metadata: {},
          created_at: "2026-06-30T12:00:00.000Z",
        }],
        error: null,
      });
      await staleLoad.promise;
    });

    expect(result.current.pendingCount).toBe(0);
    expect(result.current.pendingByOrder).toEqual({});
  });

  it("reads again when the database says that a review changed, in the one channel of the window", async () => {
    vi.useFakeTimers();
    order.mockResolvedValue({ data: [], error: null });
    renderHook(() => ({ seller: useOrderEventReviews("seller-1"), alert: useOrderEventReviews("seller-1") }));
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(order).toHaveBeenCalledTimes(2);
    expect(channel).toHaveBeenCalledTimes(1);

    const [, , tell] = channel.mock.results[0].value.on.mock.calls.find(([, { event }]) => event === "row_changed");
    tell({ payload: { table: "order_assignment_receipts", operation: "INSERT" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(order).toHaveBeenCalledTimes(2);
    tell({ payload: { table: "order_event_reviews", operation: "INSERT" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(order).toHaveBeenCalledTimes(4);
  });
});
