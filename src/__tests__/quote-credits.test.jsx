import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  service: Object.fromEntries([
    "listCredits", "listCreditReminders", "settleCredits", "saveCreditReminder", "acknowledgeCreditReminder", "dispatchDueReminders", "isPendingAlertDue", "acknowledgePendingAlert",
  ].map((name) => [name, vi.fn()])),
  time: null,
  realtime: null,
}));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: async () => mocks.time() } }));
vi.mock("../services/quoteCreditsService", () => mocks.service);
vi.mock("../services/profilesService", () => ({ listProfileNames: async () => ({ data: [{ id: "julia", name: "Julia Mota" }], error: null }) }));
vi.mock("../utils/realtimeCoordinator", () => ({ registerRealtimeListener: (listener) => { mocks.realtime = listener; return () => {}; } }));

import QuoteCredits from "../components/quote/QuoteCredits";
import { useCreditsAddress } from "../hooks/useCreditsAddress";
import { useQuoteCredits } from "../hooks/useQuoteCredits";
import { normalizeCreditRow } from "../utils/quoteCreditWorkspace";
import { makeCredit, makeReminder } from "../test-utils/quote-orders";

const NOW = "2026-12-24T15:00:00.000Z";
const ok = (data) => ({ data, error: null });
const failed = { data: null, error: { message: "Failed to fetch" } };
const hotel = { client_id: "c2", client_context: { id: "c2", name: "Hotel Marea", phone: "8095550199" } };
const setCredits = (...rows) => mocks.service.listCredits.mockResolvedValue(ok(rows.map(normalizeCreditRow)));
const setReminders = (...items) => mocks.service.listCreditReminders.mockResolvedValue(ok(items));

const onMessage = vi.fn();
const onSettled = vi.fn();
const onViewOrder = vi.fn();
let props = {};
function Credits() {
  const credits = useQuoteCredits("yo");
  const address = useCreditsAddress();
  return (
    <>
      <QuoteCredits credits={credits} address={address} userId="yo" orders={[{ id: "o-1" }]} header={{ list: { title: "Caja" }, page: { title: "Caja" }, bell: null }} covered={false} quiet={false} onViewOrder={onViewOrder} onSettled={onSettled} onMessage={onMessage} {...props} />
      <output>{useLocation().search}</output>
    </>
  );
}
const open = (search = "?view=credits") => act(async () => { render(<MemoryRouter initialEntries={[`/quote${search}`]}><Credits /></MemoryRouter>); });
const CLIENT = "?view=credits&client=c1";
const button = (name, scope = screen) => scope.getByRole("button", { name });
const press = (name, scope) => act(async () => { fireEvent.click(button(name, scope)); });
const dialog = () => within(screen.getByRole("dialog"));
const card = (name) => within(screen.getByText(name).closest("article, li"));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  localStorage.clear();
  props = { balances: {} };
  mocks.time = async () => ok(NOW);
  mocks.service.dispatchDueReminders.mockResolvedValue(ok(null));
  mocks.service.isPendingAlertDue.mockResolvedValue(ok(false));
  mocks.service.acknowledgePendingAlert.mockResolvedValue(ok(null));
  for (const step of ["settleCredits", "saveCreditReminder", "acknowledgeCreditReminder"]) mocks.service[step].mockResolvedValue(ok(true));
  setCredits(makeCredit("1"), makeCredit("2", { issued_at: "2026-11-13T12:00:00.000Z" }), makeCredit("3", hotel));
  setReminders(makeReminder({ remind_at: "2026-12-28T13:00:00.000Z" }));
});

describe("clients that owe something", () => {
  it("lists them with what they owe and nothing about amounts", async () => {
    await open();
    expect(card("Colegio San Andrés").getByText("2 facturas por cobrar")).toBeInTheDocument();
    expect(card("Hotel Marea").getByText("Sin recordatorio")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/RD\$/);
  });

  it("opens a client in its own address, and goes back", async () => {
    await open();
    await press("Ver facturas", card("Colegio San Andrés"));
    expect(screen.getByText(CLIENT)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Facturas por cobrar" })).toBeInTheDocument();
    await press(/^Regresar/);
    expect(screen.getByText("?view=credits")).toBeInTheDocument();
  });

  it("offers to try again when they could not be read", async () => {
    mocks.service.listCredits.mockResolvedValue(failed);
    await open();
    expect(screen.getByText("No pudimos cargar los créditos")).toBeInTheDocument();
    setCredits(makeCredit("1"));
    await press("Reintentar");
    expect(screen.getByText("Colegio San Andrés")).toBeInTheDocument();
  });

  it("keeps what it had when it cannot read again, but does not settle over it", async () => {
    await open();
    mocks.service.listCredits.mockResolvedValue(failed);
    await act(() => mocks.realtime.onChange({ changes: [{ id: null, operation: "RECONCILE" }] }));
    expect(screen.getByText("Colegio San Andrés")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(button(/^Saldar/, card("Colegio San Andrés"))).toBeDisabled();
  });

  it("does not offer to see everybody when there is nobody", async () => {
    setCredits();
    await open();
    expect(screen.getByText("Nadie te debe facturas")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver todos los clientes" })).not.toBeInTheDocument();
  });

  it("goes back to the list when the client of the address has no credits", async () => {
    await open("?view=credits&client=nadie");
    expect(onMessage).toHaveBeenCalledWith("Ese cliente no tiene facturas a crédito.", "error");
    expect(screen.getByText("?view=credits")).toBeInTheDocument();
  });
});

describe("settling invoices", () => {
  it("settles the chosen ones, from the oldest, with the versions that were seen", async () => {
    await open(CLIENT);
    fireEvent.click(screen.getByRole("checkbox", { name: "Saldar la factura F-1" }));
    await press("Saldar 1 factura");
    expect(dialog().getByText("F-2")).toBeInTheDocument();
    expect(dialog().getByText(/No se puede deshacer/)).toBeInTheDocument();
    fireEvent.change(dialog().getByRole("textbox"), { target: { value: " Pagó en efectivo " } });
    await press("Saldar 1 factura", dialog());
    const [[items, payment]] = mocks.service.settleCredits.mock.calls;
    expect(items).toEqual([expect.objectContaining({ order_id: "o-2", updated_at: "cobro-2" })]);
    expect(payment).toEqual({ notes: "Pagó en efectivo", method: null });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onMessage).toHaveBeenCalledWith("Factura saldada");
    expect(onSettled).toHaveBeenCalledOnce();
  });

  it("asks how the client paid when an invoice has amounts", async () => {
    props = { balances: { "o-3": 6000 } };
    await open();
    await press(/^Saldar/, card("Hotel Marea"));
    expect(button(/^Saldar/, dialog())).toBeDisabled();
    await press("Transferencia", dialog());
    await press(/^Saldar/, dialog());
    expect(mocks.service.settleCredits.mock.calls[0][1]).toEqual({ notes: "", method: "transfer" });
  });

  it("asks again, with the ones that are left, if one of them changed", async () => {
    await open();
    await press(/^Saldar/, card("Colegio San Andrés"));
    setCredits(makeCredit("1"), makeCredit("2", { status: "resolved", can_settle: false }));
    await press("Saldar 2 facturas", dialog());
    expect(mocks.service.settleCredits).not.toHaveBeenCalled();
    expect(dialog().getByRole("alert")).toHaveTextContent("Las facturas cambiaron");
    expect(dialog().queryByText("F-2")).not.toBeInTheDocument();
    await press("Saldar 1 factura", dialog());
    expect(mocks.service.settleCredits.mock.calls[0][0]).toHaveLength(1);
  });

  it("keeps the window and says why when it fails", async () => {
    mocks.service.settleCredits.mockResolvedValue(failed);
    await open();
    await press(/^Saldar/, card("Hotel Marea"));
    await press("Saldar 1 factura", dialog());
    expect(dialog().getByRole("alert")).toBeInTheDocument();
    expect(onSettled).not.toHaveBeenCalled();
  });

  it("does not choose what cannot be settled, and says why", async () => {
    setCredits(makeCredit("1"), makeCredit("2", { can_settle: false, settlement_block_reason: "La orden está bloqueada." }));
    await open(CLIENT);
    expect(screen.getByRole("checkbox", { name: "Saldar la factura F-2" })).toBeDisabled();
    expect(screen.getByText("La orden está bloqueada.")).toBeInTheDocument();
    expect(button("Saldar 1 factura")).toBeEnabled();
  });

  it("opens its own orders, and shows the data of the ones of another cashier", async () => {
    await open(CLIENT);
    await press("Ver la orden de la factura F-1");
    expect(onViewOrder).toHaveBeenCalledWith({ id: "o-1" });
    await press("Ver los datos de la factura F-2");
    expect(screen.getByRole("dialog")).toHaveTextContent("F-2");
  });

  it("keeps the closed ones with who closed them", async () => {
    setCredits(makeCredit("1", { status: "resolved", can_settle: false, resolved_at: "2026-12-20T12:00:00.000Z", resolution_note: "Transferencia", order_context: { id: "o-1", resolved_by_name: "Óscar" } }));
    await open(CLIENT);
    expect(screen.getByRole("list", { name: "Facturas saldadas" })).toHaveTextContent(/Saldada 20 dic por ÓscarTransferencia/);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});

describe("reminders", () => {
  const change = (label, value) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });

  it("makes one for tomorrow at nine, in the time of the shop", async () => {
    await open();
    await press(/recordatorio/i, card("Hotel Marea"));
    expect(button("Guardar recordatorio", dialog())).toBeDisabled();
    change("¿Para qué?", "Llamar a contabilidad");
    await press("Guardar recordatorio", dialog());
    expect(mocks.service.saveCreditReminder).toHaveBeenCalledExactlyOnceWith({ clientId: "c2", reminder: null, remindAt: "2026-12-25T13:00:00.000Z", note: "Llamar a contabilidad" });
    expect(onMessage).toHaveBeenCalledWith("Recordatorio creado", "success");
  });

  it("does not take a time that has passed, by the clock of the server", async () => {
    await open();
    await press(/recordatorio/i, card("Hotel Marea"));
    change("¿Para qué?", "Llamar");
    change("¿Cuándo hay que llamarlo?", "2026-12-24T10:00");
    await press("Guardar recordatorio", dialog());
    expect(mocks.service.saveCreditReminder).not.toHaveBeenCalled();
    expect(dialog().getByRole("alert")).toHaveTextContent("todavía no hayan pasado");
  });

  it("closes when somebody else changed it, so that nobody writes over it", async () => {
    mocks.service.saveCreditReminder.mockResolvedValue({ data: null, error: { message: "stale" } });
    await open();
    await press(/recordatorio/i, card("Colegio San Andrés"));
    setReminders(makeReminder({ remind_at: "2026-12-30T13:00:00.000Z", updated_at: "m-v2" }));
    await press("Guardar recordatorio", dialog());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onMessage).toHaveBeenCalledWith(expect.stringMatching(/^Otra persona cambió/), "error");
  });

  it("opens by itself when it is time, and attends it", async () => {
    setReminders(makeReminder());
    await open("");
    expect(screen.getByRole("dialog", { name: "Toca llamar a un cliente" })).toHaveTextContent(/Colegio San Andrés.*Llamar a contabilidad.*2 facturas por cobrar/);
    await press("Ya lo llamé", dialog());
    expect(mocks.service.acknowledgeCreditReminder).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "m1", updated_at: "m-v1" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("leaves it for later without attending it", async () => {
    setReminders(makeReminder());
    await open();
    await press("Más tarde", dialog());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mocks.service.acknowledgeCreditReminder).not.toHaveBeenCalled();
    expect(screen.getByText("El recordatorio venció ayer")).toBeInTheDocument();
  });

  it("goes from the notice to the invoices", async () => {
    setReminders(makeReminder());
    await open("");
    await press("Ver facturas", dialog());
    expect(screen.getByText(CLIENT)).toBeInTheDocument();
  });

  it("waits while something else is being done, and while it does not know the time", async () => {
    setReminders(makeReminder());
    props = { quiet: true };
    await open("");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not open without the time of the server", async () => {
    setReminders(makeReminder());
    mocks.time = async () => failed;
    await open("");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows at its time without a reload", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"], now: new Date(NOW) });
    try {
      setReminders(makeReminder({ remind_at: "2026-12-24T15:00:20.000Z" }));
      await open("");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      mocks.time = async () => ok("2026-12-24T15:00:21.000Z");
      await act(async () => { await vi.advanceTimersByTimeAsync(21_000); });
      expect(screen.getByRole("dialog", { name: "Toca llamar a un cliente" })).toBeInTheDocument();
      expect(mocks.service.dispatchDueReminders).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("notice of what is still to be collected", () => {
  beforeEach(() => mocks.service.isPendingAlertDue.mockResolvedValue(ok(true)));

  it("shows who owes something and comes before the reminders", async () => {
    setReminders(makeReminder());
    await open("");
    expect(screen.getByRole("dialog", { name: "Tienes 3 facturas por cobrar" })).toHaveTextContent(/Colegio San Andrés2 facturas.*Hotel Marea1 factura/);
    await press("Entendido", dialog());
    expect(mocks.service.acknowledgePendingAlert).toHaveBeenCalledOnce();
    expect(screen.getByRole("dialog", { name: "Toca llamar a un cliente" })).toBeInTheDocument();
  });

  it("does not interrupt for a credit given today", async () => {
    setCredits(makeCredit("1", { issued_at: new Date().toISOString() }));
    await open("");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("takes to the clients", async () => {
    await open("");
    await press("Ver clientes", dialog());
    expect(screen.getByText("?view=credits")).toBeInTheDocument();
  });

  it("stays if it could not be saved", async () => {
    mocks.service.acknowledgePendingAlert.mockResolvedValue(failed);
    await open("");
    await press("Entendido", dialog());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onMessage).toHaveBeenCalledWith(expect.stringMatching(/No se pudo guardar/), "error");
  });
});
