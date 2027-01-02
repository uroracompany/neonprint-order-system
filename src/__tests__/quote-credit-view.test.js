import { describe, expect, it } from "vitest";
import { getDefaultCreditReminderAt, toCreditReminderInput, zonedDatetimeLocalToUtcMs } from "../utils/creditReminderTime";
import { filterCreditClients, groupCreditClients, presentCreditClient, presentCreditInvoice, summarizeCredits } from "../utils/quoteCreditView";
import { normalizeCreditRow } from "../utils/quoteCreditWorkspace";
import { makeCredit, makeReminder } from "../test-utils/quote-orders";

const NOW = Date.UTC(2026, 11, 24, 15);
const of = (id, name) => ({ client_id: id, client_context: { id, name, phone: "" } });
const rows = [
  makeCredit("1"),
  makeCredit("2", { issued_at: "2026-11-13T12:00:00.000Z", can_settle: false, settlement_block_reason: "La orden está bloqueada." }),
  makeCredit("3", { status: "resolved", can_settle: false, resolved_at: "2026-12-20T12:00:00.000Z", resolved_by: "julia", resolution_note: "Transferencia" }),
  makeCredit("4", { ...of("c2", "Hotel Marea"), issued_at: "2026-10-01T12:00:00.000Z" }),
  makeCredit("5", { ...of("c3", "Bar Neón"), status: "void", can_settle: false, voided_at: "2026-12-20T12:00:00.000Z" }),
  makeCredit("6", { client_id: null, client_context: null }),
].map(normalizeCreditRow);
const groups = groupCreditClients(rows, [makeReminder(), makeReminder({ id: "m2", client_id: "c2", visibility_scope: "admin_and_quote" })], NOW);
const find = (filters) => filterCreditClients(groups, filters).map(({ id }) => id);

describe("clients that owe something", () => {
  it("groups the invoices, first who must be called and then the oldest debt", () => {
    expect(groups.map(({ id }) => id)).toEqual(["c1", "c2", "c3"]);
    expect(groups[0]).toMatchObject({ isDue: true, oldestOpenIssuedAt: "2026-11-13T12:00:00.000Z" });
    expect(groups[0].open.map(({ order_id: id }) => id)).toEqual(["o-1", "o-2"]);
    expect(groups[0].settleable.map(({ order_id: id }) => id)).toEqual(["o-1"]);
    expect(groups[0].closed).toHaveLength(1);
  });

  it("takes only the reminder that all of Control de caja shares", () => {
    expect(groups[0].reminder.id).toBe("m1");
    expect(groups[1].reminder).toBeNull();
  });

  it("filters by what they owe, and finds them by any of their invoices", () => {
    expect(find({ category: "open" })).toEqual(["c1", "c2"]);
    expect(find({ category: "due" })).toEqual(["c1"]);
    expect(find({ category: "clear" })).toEqual(["c3"]);
    expect(find({ category: "settled" })).toEqual(["c1", "c3"]);
    expect(find({ search: "marea" })).toEqual(["c2"]);
    expect(find({ search: "f-3" })).toEqual(["c1"]);
    expect(find({ search: "555-0112" })).toEqual(["c1"]);
    expect(summarizeCredits(groups)).toEqual({ clients: 2, invoices: 3, due: 1, settled: 1, clear: 1, all: 3 });
  });

  it("says how much is owed, since when and when to call, without amounts", () => {
    const [school, hotel, bar] = groups.map((group) => presentCreditClient(group, { now: NOW }));
    expect(school).toMatchObject({ client: "Colegio San Andrés", phone: "809-555-0112", title: "2 facturas por cobrar", isOld: true, notice: { tone: "returned", text: "El recordatorio venció ayer" } });
    expect(school.age).toMatch(/^La más antigua, /);
    expect(hotel).toMatchObject({ title: "1 factura por cobrar", notice: { text: "Sin recordatorio" } });
    expect(bar).toMatchObject({ title: "Nada por cobrar", age: "", notice: { text: "Está al día" } });
    expect(bar.quick.every(({ disabled, reason }) => disabled && reason)).toBe(true);
    expect(JSON.stringify([school, hotel, bar])).not.toMatch(/RD\$|amount|balance/);
  });

  it("waits for fresh invoices before settling or reminding", () => {
    const quick = (options) => presentCreditClient(groups[0], { now: NOW, ...options }).quick.map(({ disabled }) => disabled);
    expect(quick({})).toEqual([false, false]);
    expect(quick({ ready: false })).toEqual([true, true]);
    expect(quick({ remindersReady: false })).toEqual([true, false]);
  });

  it("says why an invoice cannot be settled, and who closed it", () => {
    const show = (item) => presentCreditInvoice(item, { names: { julia: "Julia Mota" }, now: NOW });
    expect(show(rows[1])).toMatchObject({ canSettle: false, problem: "La orden está bloqueada.", isOld: true });
    expect(show(rows[2]).closing).toEqual({ text: "Saldada 20 dic por Julia Mota", note: "Transferencia" });
    expect(show(rows[4]).closing.text).toBe("Anulada 20 dic por Control de caja");
  });
});

describe("time of the reminders", () => {
  it("is always the time of the shop", () => {
    expect(zonedDatetimeLocalToUtcMs("2026-12-25T09:00")).toBe(Date.UTC(2026, 11, 25, 13));
    expect(toCreditReminderInput(Date.UTC(2026, 11, 25, 2))).toBe("2026-12-24T22:00");
    expect(zonedDatetimeLocalToUtcMs("mañana")).toBeNaN();
    expect(toCreditReminderInput(NaN)).toBe("");
  });

  it("starts tomorrow at nine, also at the end of the year", () => {
    expect(getDefaultCreditReminderAt(NOW)).toBe("2026-12-25T09:00");
    expect(getDefaultCreditReminderAt(Date.UTC(2026, 11, 31, 15), 3)).toBe("2027-01-03T09:00");
  });
});
