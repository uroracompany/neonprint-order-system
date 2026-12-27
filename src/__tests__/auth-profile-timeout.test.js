import { beforeEach, describe, expect, it, vi } from "vitest";

const fromMock = vi.hoisted(() => vi.fn());

vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: fromMock,
  },
}));

import { __resetAuthProfileRequests, getAuthProfile } from "../utils/authProfile";

const profileQuery = (result) => ({
  select: vi.fn(() => ({
    eq: vi.fn(() => ({
      single: vi.fn(() => result),
    })),
  })),
});

describe("auth profile loading", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetAuthProfileRequests();
  });

  const slow = { timeoutMs: 1, retryMs: 1 };

  it("asks again by itself when the server is slow, once for everybody who waits", async () => {
    const profile = { id: "user-1", role: "quote" };
    fromMock
      .mockReturnValueOnce(profileQuery(new Promise(() => {})))
      .mockReturnValueOnce(profileQuery(Promise.resolve({ data: null, error: { code: "57014" } })))
      .mockReturnValueOnce(profileQuery(Promise.resolve({ data: profile, error: null })));
    await expect(Promise.all([getAuthProfile("user-1", slow), getAuthProfile("user-1", slow)])).resolves.toEqual([profile, profile]);
    expect(fromMock).toHaveBeenCalledTimes(3);
  });

  it("does not insist when the server says that there is no such profile", async () => {
    fromMock.mockReturnValueOnce(profileQuery(Promise.resolve({ data: null, error: { code: "PGRST116" } })));
    await expect(getAuthProfile("user-1", slow)).rejects.toMatchObject({ code: "PGRST116" });
    expect(fromMock).toHaveBeenCalledOnce();
  });

  it("times out a stuck profile request and allows a later retry", async () => {
    const stuck = profileQuery(new Promise(() => {}));
    fromMock.mockReturnValueOnce(stuck).mockReturnValueOnce(stuck).mockReturnValueOnce(stuck);

    await expect(getAuthProfile("user-1", slow))
      .rejects.toMatchObject({ code: "PROFILE_TIMEOUT", status: 408 });

    const profile = { id: "user-1", role: "digital_producer" };
    fromMock.mockReturnValueOnce(profileQuery(Promise.resolve({ data: profile, error: null })));

    await expect(getAuthProfile("user-1", { timeoutMs: 100 }))
      .resolves.toEqual(profile);
    expect(fromMock).toHaveBeenCalledTimes(4);
  });
});
