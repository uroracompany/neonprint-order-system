import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import useFlowTrackerRealtime from "../hooks/useFlowTrackerRealtime";
import PageTracking from "../pages/page-tracking";

vi.mock("../hooks/useFlowTrackerRealtime", () => ({ default: vi.fn() }));

const reply = (status, body = {}, headers = {}) => ({
  ok: status === 200,
  status,
  headers: { get: (name) => headers[name] ?? null },
  json: async () => body,
});
const orderReply = (extra = {}) => reply(200, {
  order: {
    id: "abcdef12-1234-1234-1234-123456789abc",
    status: "in_Production",
    payment_status: "pagado",
    created_at: "2026-12-12T15:00:00Z",
    delivery_date: "2026-12-23",
    production_files: [{ file_index: 1, display_label: "Banner principal", status: "in_production" }],
    ...extra,
  },
  events: [],
});
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const openPage = async (token = "token-a") => {
  const view = render(
    <MemoryRouter initialEntries={[`/track/${token}`]}>
      <Link to="/track/token-b">Otro enlace</Link>
      <Routes><Route path="/track/:token" element={<PageTracking />} /></Routes>
    </MemoryRouter>,
  );
  await settle();
  return view;
};
const heading = () => screen.getByRole("heading", { level: 1 });

describe("public tracking page", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the order once, with its current stage, parts and help links", async () => {
    fetch.mockResolvedValue(orderReply());
    await openPage();

    expect(heading()).toHaveTextContent("Tu pedido está en producción");
    expect(screen.getByText("Etapa 4 de 7")).toBeInTheDocument();
    expect(screen.getAllByText("Banner principal")).toHaveLength(1);
    const current = document.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(within(current[0]).getByText("En producción")).toBeInTheDocument();
    const whatsapp = screen.getByRole("link", { name: /WhatsApp/ });
    expect(whatsapp.href).toContain("ABCDEF12");
    expect(whatsapp.href).not.toContain("token-a");
  });

  it.each([
    ["a server error", () => Promise.resolve(reply(500))],
    ["a network error", () => Promise.reject(new TypeError("offline"))],
    ["too many requests", () => Promise.resolve(reply(429, {}, { "Retry-After": "30" }))],
  ])("keeps the order visible after %s", async (_name, fail) => {
    fetch.mockResolvedValueOnce(orderReply()).mockImplementationOnce(fail);
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await settle();

    expect(heading()).toHaveTextContent("Tu pedido está en producción");
    expect(screen.getByRole("status")).toHaveTextContent("No pudimos actualizar");
  });

  it("waits for Retry-After before asking again", async () => {
    fetch.mockResolvedValueOnce(orderReply())
      .mockResolvedValueOnce(reply(429, {}, { "Retry-After": "30" }))
      .mockResolvedValue(orderReply());
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await settle();
    expect(screen.getByRole("button", { name: "Actualizar" })).toBeDisabled();

    await act(async () => { useFlowTrackerRealtime.mock.lastCall[0].onChange(); });
    await settle(29_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await settle(1_100);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "Actualizar" })).toBeEnabled();
  });

  it("shows loading, not a blank page, when retrying a failed first load", async () => {
    const second = deferred();
    fetch.mockResolvedValueOnce(reply(500)).mockReturnValueOnce(second.promise);
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Intentar de nuevo" }));
    expect(heading()).toHaveTextContent("Cargando tu pedido");

    second.resolve(orderReply());
    await settle();
    expect(heading()).toHaveTextContent("Tu pedido está en producción");
  });

  it("leaves the skeleton over the order while it fades, then removes it", async () => {
    fetch.mockResolvedValue(orderReply());
    await openPage();
    expect(document.querySelector(".ctrk-skeleton.is-leaving")).toHaveAttribute("aria-hidden", "true");
    expect(heading()).toHaveTextContent("Tu pedido está en producción");
    await settle(500);
    expect(document.querySelector(".ctrk-skeleton")).toBeNull();
  });

  it("explains an unknown link without offering a retry", async () => {
    fetch.mockResolvedValue(reply(404));
    await openPage();
    expect(heading()).toHaveTextContent("No encontramos este pedido");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("loads again when a live change arrives during a request", async () => {
    const first = deferred();
    fetch.mockReturnValueOnce(first.promise).mockResolvedValue(orderReply({ status: "in_Completed" }));
    await openPage();
    await act(async () => { useFlowTrackerRealtime.mock.lastCall[0].onChange(); });
    expect(fetch).toHaveBeenCalledTimes(1);

    first.resolve(orderReply());
    await settle(10);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(heading()).toHaveTextContent("Tu pedido está listo");
  });

  it("never shows one link's order under another link", async () => {
    const slow = deferred();
    fetch.mockReturnValueOnce(slow.promise).mockResolvedValue(orderReply({ status: "in_Delivered" }));
    await openPage("token-a");
    fireEvent.click(screen.getByRole("link", { name: "Otro enlace" }));
    slow.resolve(orderReply());
    await settle();

    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ token: "token-b" });
    expect(heading()).toHaveTextContent("Tu pedido fue entregado");
  });

  it("waits while the tab is hidden and loads when it is visible again", async () => {
    fetch.mockResolvedValue(orderReply());
    await openPage();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await settle(3 * 60_000);
    expect(fetch).toHaveBeenCalledTimes(1);

    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(fetch).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
  });

  it("gives up on a request that never answers and tries less often", async () => {
    fetch.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    }));
    await openPage();
    await settle(20_000);
    expect(heading()).toHaveTextContent("No pudimos cargar tu pedido");
    await settle(119_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await settle(1_100);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("stops asking after leaving the page", async () => {
    fetch.mockResolvedValue(orderReply());
    const { unmount } = await openPage();
    unmount();
    await settle(10 * 60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
