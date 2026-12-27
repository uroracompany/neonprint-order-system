import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConnectionStatusBanner from "../components/ConnectionStatusBanner";
import { useReadings } from "../hooks/useReadings";
import { isAnyListLate } from "../utils/freshness";

const changed = (...ids) => ids.map((id) => ({ id, operation: "UPDATE" }));
const setup = () => {
  const view = renderHook(() => useReadings());
  const { begin, reset } = view.result.current;
  begin().accept();
  return { ...view, begin, reset };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useReadings", () => {
  it("reads everything the first time and only what changed after that", () => {
    const { begin } = setup();
    const first = begin(changed("o1"));
    expect(first.ids).toEqual(["o1"]);
    expect(first.accept()).toBe(true);
    expect(begin(changed("o2")).ids).toEqual(["o2"]);
    expect(begin().ids).toBeNull();
  });

  it("does not lose a change whose answer was passed by a newer one", () => {
    const { begin } = setup();
    const first = begin(changed("o1"));
    const second = begin(changed("o2"));
    expect(second.ids).toEqual(["o1", "o2"]);
    expect(second.accept()).toBe(true);
    // The old answer arrives late: it does not take the list back.
    expect(first.accept()).toBe(false);
  });

  it("moves forward when the server is slower than the changes", () => {
    const { begin } = setup();
    const first = begin(changed("o1"));
    begin(changed("o2"));
    expect(first.accept()).toBe(true);
    expect(begin(changed("o3")).ids).toEqual(["o1", "o2", "o3"]);
  });

  it("keeps waiting for what a failed reading did not bring", () => {
    const { begin } = setup();
    expect(begin(changed("o1")).fail()).toBe(true);
    expect(begin(changed("o2")).ids).toEqual(["o1", "o2"]);
  });

  it("reads everything when too much changed, and when the list is another one", () => {
    const { begin, reset } = setup();
    expect(begin(changed(...Array.from({ length: 11 }, (_, i) => `o${i}`))).ids).toBeNull();
    const old = begin();
    reset();
    expect(old.accept()).toBe(false);
    expect(begin(changed("o1")).ids).toBeNull();
  });
});

describe("lists that may be old", () => {
  it("says it while the server takes long, and not once it answered", () => {
    render(<ConnectionStatusBanner />);
    const { begin } = setup();
    const reading = begin();
    act(() => vi.advanceTimersByTime(7_000));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole("status")).toHaveTextContent("El sistema va lento");
    act(() => { reading.accept(); });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says it when a reading failed, until another one works or the list is closed", () => {
    const { begin, unmount } = setup();
    begin().fail();
    expect(isAnyListLate()).toBe(true);
    begin().accept();
    expect(isAnyListLate()).toBe(false);
    begin().fail();
    unmount();
    expect(isAnyListLate()).toBe(false);
  });
});
