import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ConnectionStatusBanner from "../components/ConnectionStatusBanner";

const page = (entry) => `<html><head><script>if (a > b) {}</script><script type="module" crossorigin src="${entry}"></script></head></html>`;
const answer = (body, ok = true) => vi.fn(async () => ({ ok, text: async () => body }));
const wait = (minutes) => act(() => vi.advanceTimersByTimeAsync(minutes * 60_000));
let own;

beforeEach(() => {
  vi.useFakeTimers();
  own = document.createElement("script");
  own.type = "module";
  own.setAttribute("src", "/assets/index-old.js");
  document.head.append(own);
});
afterEach(() => {
  own.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

it("offers to update a window that was left open with the old version", async () => {
  vi.stubGlobal("fetch", answer(page("/assets/index-old.js")));
  render(<ConnectionStatusBanner />);
  await wait(11);
  expect(fetch).toHaveBeenCalledWith("/index.html", { cache: "no-store" });
  expect(screen.queryByRole("status")).not.toBeInTheDocument();

  vi.stubGlobal("fetch", answer(page("/assets/index-new.js")));
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  await wait(2);
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(screen.getByRole("status")).toHaveTextContent("Hay una versión nueva");
  expect(screen.getByRole("button", { name: "Actualizar" })).toBeInTheDocument();
});

it("says nothing when the server does not answer with the page, nor to a client who follows an order", async () => {
  vi.stubGlobal("fetch", answer(page("/assets/challenge.js"), false));
  const { unmount } = render(<ConnectionStatusBanner />);
  await wait(11);
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  unmount();

  window.history.replaceState(null, "", "/track/abc");
  fetch.mockClear();
  render(<ConnectionStatusBanner />);
  await wait(11);
  expect(fetch).not.toHaveBeenCalled();
});
