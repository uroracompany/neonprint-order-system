import { describe, expect, it } from "vitest";
import { NO_CLIENT_FILTER_VALUE } from "../utils/clients";
import { QUOTE_FILTER_DEFAULTS, QUOTE_STAT_FILTERS, filterQuoteOrders, getQuoteActiveStat, getQuotePageOptions, summarizeQuoteOrders } from "../utils/quoteOrderFilters";
import { AUTHORIZED, makeQuoteOrder } from "../test-utils/quote-orders";

const now = new Date(2026, 11, 24, 11);
const at = (day, hour = 12) => new Date(2026, 11, day, hour).toISOString();
const orders = [
  makeQuoteOrder({ id: "cobrar", created_at: at(24, 9) }),
  makeQuoteOrder({ id: "parcial", payment_status: "parcial", created_at: at(23, 9), client_id: "c2", client_name: "Hotel Marea", invoice_number: "F-77" }),
  makeQuoteOrder({ id: "pagada", payment_status: "pagado", ...AUTHORIZED, status: "in_Production", created_at: at(20), seller_id: "luis" }),
  makeQuoteOrder({ id: "devuelta", status: "in_Design", return_reason: "Falta la medida", created_at: at(1), order_type: "911" }),
  makeQuoteOrder({ id: "cancelada", status: "cancelled", created_at: new Date(2026, 9, 1).toISOString(), client_id: null }),
  makeQuoteOrder({ id: "archivada", is_archived_quote: true, payment_status: "pagado", status: "in_Delivered", created_at: new Date(2026, 9, 2).toISOString() }),
];
const paidToday = new Set(["pagada"]);
const names = { carla: "Carla Ruiz", luis: "Luis Cruz" };
const find = (filters = {}, search = "") => filterQuoteOrders(orders, { filters: { ...QUOTE_FILTER_DEFAULTS, ...filters }, search, names, paidToday, now }).map(({ id }) => id);

describe("filters of the orders of Caja", () => {
  it.each([
    [{}, ["cobrar", "parcial", "pagada", "devuelta", "cancelada", "archivada"]],
    [{ archive: "active" }, ["cobrar", "parcial", "pagada", "devuelta", "cancelada"]],
    [{ archive: "returned" }, ["devuelta"]],
    [{ archive: "archived" }, ["archivada"]],
    [{ archive: "cancelled" }, ["cancelada"]],
    [{ step: "charge" }, ["cobrar"]],
    [{ step: "authorize" }, ["parcial"]],
    [{ step: "partial" }, ["parcial"]],
    [{ step: "paidToday" }, ["pagada"]],
    [{ status: "in_Production" }, ["pagada"]],
    [{ payment: "pagado" }, ["pagada", "archivada"]],
    [{ priority: "urgent" }, ["devuelta"]],
    [{ created: "today" }, ["cobrar"]],
    [{ created: "yesterday" }, ["parcial"]],
    [{ created: "3days" }, ["cobrar", "parcial"]],
    [{ created: "7days" }, ["cobrar", "parcial", "pagada"]],
    [{ created: "month" }, ["cobrar", "parcial", "pagada", "devuelta"]],
    [{ client: "c2" }, ["parcial"]],
    [{ client: NO_CLIENT_FILTER_VALUE }, ["cancelada"]],
    [{ seller: "luis" }, ["pagada"]],
    [{ archive: "active", payment: "pagado" }, ["pagada"]],
  ])("%o", (filters, ids) => {
    expect(find(filters)).toEqual(ids);
  });

  it("finds an order by its client, its invoice, its salesperson or its number", () => {
    expect(find({}, "marea")).toEqual(["parcial"]);
    expect(find({}, "f-77")).toEqual(["parcial"]);
    expect(find({}, "luis cruz")).toEqual(["pagada"]);
    expect(find({}, "archivada")).toEqual(["archivada"]);
  });

  it("counts what each counter shows when it is pressed", () => {
    const summary = summarizeQuoteOrders(orders, paidToday);
    expect(summary).toMatchObject({ total: 6, active: 5, returned: 1, archived: 1, cancelled: 1 });
    for (const [stat, filters] of Object.entries(QUOTE_STAT_FILTERS)) {
      expect(find(filters), stat).toHaveLength(summary[stat]);
      expect(getQuoteActiveStat({ ...QUOTE_FILTER_DEFAULTS, ...filters })).toBe(stat);
    }
    expect(getQuoteActiveStat(QUOTE_FILTER_DEFAULTS)).toBeFalsy();
  });

  it("does not leave a place to create orders", () => {
    expect(getQuotePageOptions({ viewMode: "cards", columns: 4, search: "", filters: QUOTE_FILTER_DEFAULTS })).toMatchObject({ showCreate: false, reserveFirstSlot: false });
  });
});
