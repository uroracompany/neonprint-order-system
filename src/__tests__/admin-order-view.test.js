import { describe, expect, it, vi } from "vitest";

vi.mock("../../supabaseClient", () => ({ supabase: {} }));

import { AUTHORIZED, makeQuoteOrder } from "../test-utils/quote-orders";
import { getCareCards, getStageRows } from "../utils/adminHomeView";
import { getAdminActions, getDestinations, getMoveReasons, getPaymentOptions, toReason } from "../utils/adminOrderActions";
import { filterAdminOrders, summarizeAdminOrders } from "../utils/adminOrderFilters";
import { getAdminHolders, getAdminSummary, getTellAction, presentAdminOrder } from "../utils/adminOrderView";

const NOW = new Date("2026-12-26T16:00:00Z");
const NAMES = { carla: "Carla Ruiz", monica: "Mónica Pérez", yo: "Julia Mota", diego: "Diego Paz" };
const see = (order = {}, options = {}) => presentAdminOrder(makeQuoteOrder({ status_changed_at: "2026-12-24T12:00:00Z", ...order }), { names: NAMES, now: NOW, ...options });
const invoice = (extra) => ({ id: "f1", status: "partial", total: 5000, balance: 2000, ...extra });

describe("in what an order is", () => {
  it("answers in words that can be said to the client", () => {
    expect(see({ status: "Pending" }).answer).toBe("Ya la recibimos. Falta pasarla a Diseño.");
    expect(see().answer).toBe("El diseño está listo. Falta el pago.");
    expect(see(AUTHORIZED).answer).toBe("Ya está aprobada. Falta imprimirla.");
    expect(see({ status: "in_Completed" }).answer).toBe("Está lista. Falta completar el pago.");
    expect(see({ status: "in_Completed", payment_status: "credito" }).answer).toBe("Está lista. Ya puede buscarla.");
    expect(see({ status: "cancelled" }).answer).toBe("Se canceló.");
    expect(see({ operational_status: "blocked" }).answer).toBe("Está detenida por ahora.");
  });

  it("knows who has it and since when", () => {
    expect(see().holder).toMatchObject({ name: "Julia Mota", isPerson: true, text: "En Caja hace 2 días" });
    expect(see({ quote_id: null }).holder).toMatchObject({ name: "Por asignar", isPerson: false });
    const makers = [{ assigned_to: "diego" }, { assigned_to: "monica" }];
    expect(see({ status: "in_Production", order_production_assignments: makers }).holder.name).toBe("Diego Paz y 1 más");
  });

  it("stops pointing at Caja once Caja said yes", () => {
    const view = see(AUTHORIZED);
    expect(view.holder).toMatchObject({ name: "Mónica Pérez", text: "Falta enviarla a Producción hace 2 días" });
    expect(getAdminSummary(view).detail).toBe("Caja ya autorizó. Falta que Mónica Pérez la envíe a Producción.");
    expect(getAdminHolders(view, NAMES, new Set()).find((holder) => holder.isNow).area).toBe("Diseño");
  });

  it("says which file waits for Diseño", () => {
    const view = see({ status: "in_Production", order_production_files: [{ id: "a", public_label: "Banner", problem: "No abre" }] });
    expect(view.returned).toBe(true);
    expect(getAdminSummary(view).detail).toBe("Banner: No abre");
  });

  it("says what is owed by the invoice, and without one only after Caja", () => {
    expect(see({}, { invoice: invoice() })).toMatchObject({ owes: true, debt: 2000 });
    expect(see({ status: "in_Delivered", payment_status: "credito" })).toMatchObject({ owes: true, debt: null });
    expect(see()).toMatchObject({ owes: false, paymentTag: null });
  });

  it("writes the message for the client, with its date only while it is coming", () => {
    expect(decodeURIComponent(getTellAction(see()).href)).toContain("El diseño está listo. Falta el pago. Sale");
    expect(decodeURIComponent(getTellAction(see({ delivery_date: "2026-12-20" })).href)).not.toContain("Debía salir");
    expect(getTellAction(see({ client_contact: "" }))).toBeNull();
  });

  it("offers to change only who the database lets change", () => {
    const holders = getAdminHolders(see(), NAMES, new Set(["set_quote_assignee"]));
    expect(holders.find((holder) => holder.isNow)).toMatchObject({ area: "Caja", name: "Julia Mota", action: { key: "set_quote_assignee" } });
    expect(holders.filter((holder) => holder.action)).toHaveLength(1);
  });

  it("explains a blocked order with its reason", () => {
    expect(getAdminSummary(see({ operational_status: "blocked", blocked_reason_detail: "Falta vinil" }))).toEqual({ eyebrow: "Bloqueada", title: "Nadie la puede trabajar", detail: "Falta vinil" });
  });
});

describe("the list", () => {
  const views = [
    see({ id: "normal", delivery_date: "2026-12-28" }),
    see({ id: "tarde", delivery_date: "2026-12-20", status: "in_Design" }),
    see({ id: "911", delivery_date: "2026-12-30", order_type: "orden 911" }),
    see({ id: "quieta", delivery_date: "2026-12-29", status_changed_at: "2026-12-10T12:00:00Z" }),
    see({ id: "lista", status: "in_Delivered", payment_status: "pagado", delivered_at: "2026-12-25T12:00:00Z" }),
    see({ id: "guardada", is_archived_admin: true }),
  ];
  const ids = (list) => filterAdminOrders(views, list).map((view) => view.id);

  it("puts the 911 first and then goes by date", () => {
    expect(ids({ scope: "run" })).toEqual(["911", "tarde", "normal", "quieta"]);
    expect(ids({ scope: "all" }).at(-1)).toBe("lista");
  });

  it("separates the late ones and the ones that do not move", () => {
    expect(ids({ scope: "late" })).toEqual(["tarde"]);
    expect(ids({ scope: "stuck" })).toEqual(["quieta"]);
    expect(ids({ scope: "run", stage: "design" })).toEqual(["tarde"]);
  });

  it("keeps apart the ones whoever looks has now", () => {
    const mine = [see({ id: "suya", quote_id: "yo" }, { userId: "yo" }), see({ id: "de otro", quote_id: "julia" }, { userId: "yo" }), see({ id: "ya entregada", quote_id: "yo", status: "in_Delivered" }, { userId: "yo" })];
    expect(filterAdminOrders(mine, { scope: "mine" }).map((view) => view.id)).toEqual(["suya"]);
    expect(summarizeAdminOrders(mine, "mine").scopes.mine).toBe(1);
  });

  it("counts the stages of what is chosen, with the delivered ones always", () => {
    const { scopes, stages } = summarizeAdminOrders(views, "run");
    expect(scopes).toEqual({ run: 4, mine: 0, late: 1, stuck: 1, owes: 0, all: 5 });
    expect(stages.quote).toEqual({ total: 3, late: 0 });
    expect(stages.done.total).toBe(1);
  });

  it("gives Inicio what needs care, the worst first, and how many each stage has", () => {
    const cards = getCareCards(views, { old: { amount: 15000, count: 2, oldest: { client_name: "Colegio Sur", days: 104 } }, gone: [{}] });
    expect(cards.map((card) => card.key)).toEqual(["debts", "late", "stuck", "gone"]);
    expect(cards[1]).toMatchObject({ title: "1 orden atrasada", text: "La más vieja es de Café Aurora. Está en Diseño, con Mónica Pérez.", go: { tab: "orders", scope: "late" } });
    expect(getCareCards([], { old: null, gone: [] })).toEqual([]);
    expect(getStageRows(views).find((row) => row.key === "design")).toMatchObject({ value: 1, note: "1 atrasada" });
  });
});

describe("what can be done", () => {
  const item = (key, extra = {}) => ({ key, available: true, ...extra });
  const catalog = {
    actions: [item("return_to_design"), item("route_production"), item("block_order"), item("register_payment", { requirements: { payment_statuses: ["pagado", "parcial"] } })],
    unavailable_actions: [item("cancel_order", { available: false, disabled_reason: "Ya se imprimió" })],
    internal_actions: [{ key: "edit_order" }],
  };
  const keysOf = (view, options) => getAdminActions(view, options).map((action) => action.key);

  it("orders the actions and says why one is not possible", () => {
    const actions = getAdminActions(see(), { catalog, invoice: null });
    expect(actions.map((action) => action.key)).toEqual(["move", "block_order", "cancel_order"]);
    expect(actions.at(-1)).toMatchObject({ disabled: true, hint: "Ya se imprimió" });
    expect(getAdminActions(see(), { catalog: null })).toEqual([]);
  });

  it("leaves the payment to the invoice when there is one", () => {
    const paid = see({ payment_status: "parcial" });
    expect(keysOf(paid, { catalog, invoice: null })).toContain("pay");
    expect(keysOf(paid, { catalog, invoice: invoice() })).not.toContain("pay");
  });

  it("asks to free a blocked order first", () => {
    const actions = getAdminActions(see({ operational_status: "blocked" }), { catalog: { actions: [item("resume_order")] }, invoice: null });
    expect(actions[0].key).toBe("resume_order");
    expect(actions.filter((action) => action.disabled).map((action) => action.key)).toEqual(["move", "cancel_order"]);
  });

  it("offers to go on before going back, each with its reasons", () => {
    const [onward, back] = getDestinations(catalog.actions);
    expect([onward.label, back.label]).toEqual(["Producción", "Diseño"]);
    expect(getMoveReasons(back)).toContain("Se envió por error");
    expect(toReason("Falta material").category).toBe("operational_priority");
    expect(toReason("Otra cosa que pasó").category).toBe("other");
    expect(getPaymentOptions(catalog).map((option) => option.label)).toEqual(["Pagada", "Una parte"]);
  });
});
