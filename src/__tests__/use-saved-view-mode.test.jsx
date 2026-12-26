import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSavedViewMode } from "../hooks/useSavedViewMode";

const open = (userId, screen = "seller-orders") => renderHook(
  ({ user }) => useSavedViewMode(screen, user),
  { initialProps: { user: userId } },
);
const choose = (hook, mode) => act(() => hook.result.current[1](mode));

describe("useSavedViewMode", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("starts in cards until the user chooses", () => {
    expect(open("ana").result.current[0]).toBe("cards");
  });

  it("opens again with the view the user chose, whichever it was", () => {
    const first = open("ana");
    choose(first, "table");
    expect(first.result.current[0]).toBe("table");
    first.unmount();

    const second = open("ana");
    expect(second.result.current[0]).toBe("table");
    choose(second, "cards");
    second.unmount();

    expect(open("ana").result.current[0]).toBe("cards");
  });

  it("keeps each user's and each screen's choice apart", () => {
    choose(open("ana"), "table");
    expect(open("luis").result.current[0]).toBe("cards");
    expect(open("ana", "other-orders").result.current[0]).toBe("cards");
  });

  it("shows the choice of the user who signs in without reopening the screen", () => {
    choose(open("ana"), "table");
    const hook = open(undefined);
    expect(hook.result.current[0]).toBe("cards");
    hook.rerender({ user: "ana" });
    expect(hook.result.current[0]).toBe("table");
    hook.rerender({ user: "luis" });
    expect(hook.result.current[0]).toBe("cards");
  });

  it("ignores a saved value that is not a view", () => {
    choose(open("ana"), "table");
    const [key] = Object.keys(window.localStorage);
    window.localStorage.setItem(key, "gallery");
    expect(open("ana").result.current[0]).toBe("cards");
  });

  it("still changes the view when the browser does not allow saving", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const hook = open("ana");
    choose(hook, "table");
    expect(hook.result.current[0]).toBe("table");
  });
});
