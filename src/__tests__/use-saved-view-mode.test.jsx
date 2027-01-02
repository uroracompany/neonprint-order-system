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

  it("starts in the table until the user chooses", () => {
    expect(open("ana").result.current[0]).toBe("table");
  });

  it("opens again with the view the user chose, whichever it was", () => {
    const first = open("ana");
    choose(first, "cards");
    expect(first.result.current[0]).toBe("cards");
    first.unmount();

    const second = open("ana");
    expect(second.result.current[0]).toBe("cards");
    choose(second, "table");
    second.unmount();

    expect(open("ana").result.current[0]).toBe("table");
  });

  it("keeps each user's and each screen's choice apart", () => {
    choose(open("ana"), "cards");
    expect(open("luis").result.current[0]).toBe("table");
    expect(open("ana", "other-orders").result.current[0]).toBe("table");
  });

  it("shows the choice of the user who signs in without reopening the screen", () => {
    choose(open("ana"), "cards");
    const hook = open(undefined);
    expect(hook.result.current[0]).toBe("table");
    hook.rerender({ user: "ana" });
    expect(hook.result.current[0]).toBe("cards");
    hook.rerender({ user: "luis" });
    expect(hook.result.current[0]).toBe("table");
  });

  it("ignores a saved value that is not a view", () => {
    choose(open("ana"), "cards");
    const [key] = Object.keys(window.localStorage);
    window.localStorage.setItem(key, "gallery");
    expect(open("ana").result.current[0]).toBe("table");
  });

  it("still changes the view when the browser does not allow saving", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const hook = open("ana");
    choose(hook, "cards");
    expect(hook.result.current[0]).toBe("cards");
  });
});
