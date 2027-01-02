import { describe, expect, it } from "vitest";
import { NO_CLIENT_FILTER_VALUE } from "../utils/clients";
import { QUOTE_FILTER_DEFAULTS, filterQuoteOrders, hasQuoteFilters, summarizeQuoteOrders } from "../utils/quoteOrderFilters";
import { AUTHORIZED, makeQuoteOrder } from "../test-utils/quote-orders";

const now = new Date(2026, 11, 24, 11);
const orders = [
  makeQuoteOrder({ id: "espera", payment_status: "pagado", client_id: "c2", client_name: "Hotel Marea", invoice_number: "F-77" }),
  makeQuoteOrder({ id: "parcial", payment_status: "parcial", status: "in_Production", ...AUTHORIZED, seller_id: "luis", delivery_date: "2026-12-20" }),
  makeQuoteOrder({ id: "cancelada", status: "cancelled", client_id: null }),
  makeQuoteOrder({ id: "archivada", is_archived_quote: true, payment_status: "pagado", status: "in_Delivered" }),
];
const names = { carla: "Carla Ruiz", luis: "Luis Cruz" };
const find = (filters = {}, search = "") => filterQuoteOrders(orders, { filters: { ...QUOTE_FILTER_DEFAULTS, ...filters }, search, names, now }).map(({ id }) => id);

describe("filters of the orders without an invoice of Control de caja", () => {
  it.each([
    [{}, ["espera", "parcial", "cancelada", "archivada"]],
    [{ category: "waiting" }, ["espera"]],
    [{ category: "partial" }, ["parcial"]],
    [{ category: "archived" }, ["archivada"]],
    [{ status: "in_Production" }, ["parcial"]],
    [{ delivery: "overdue" }, ["parcial"]],
    [{ client: "c2" }, ["espera"]],
    [{ client: NO_CLIENT_FILTER_VALUE }, ["cancelada"]],
    [{ category: "waiting", client: NO_CLIENT_FILTER_VALUE }, []],
  ])("%o", (filters, ids) => {
    expect(find(filters)).toEqual(ids);
  });

  it("finds an order by its client, its code, whoever sold it or its number", () => {
    expect(find({}, "marea")).toEqual(["espera"]);
    expect(find({}, "f-77")).toEqual(["espera"]);
    expect(find({}, "luis cruz")).toEqual(["parcial"]);
    expect(find({}, "archivada")).toEqual(["archivada"]);
  });

  it("counts in each category what it shows when it is pressed", () => {
    for (const [category, count] of Object.entries(summarizeQuoteOrders(orders))) expect(find({ category }), category).toHaveLength(count);
  });

  it("knows when something is filtered", () => {
    expect(hasQuoteFilters(QUOTE_FILTER_DEFAULTS)).toBe(false);
    expect(hasQuoteFilters({ ...QUOTE_FILTER_DEFAULTS, client: "c2" })).toBe(true);
  });
});
