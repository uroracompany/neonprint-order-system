import { describe, expect, it } from "vitest";
import {
  isAfterDelivery,
  getOrderCode, getOrderCreatedLabel, getOrderDelivery, getOrderReturnTitle, getOrderStage, isOrderReturned,
} from "../utils/orderStage";
import { getPageOfOffset, getPageWindow } from "../utils/pageWindow";
import { buildClientWhatsAppUrl } from "../utils/clientWhatsApp";
import { getSellerPageOptions, SELLER_FILTER_DEFAULTS } from "../utils/sellerOrderFilters";

// 11 p. m. in Santo Domingo; already the 25th in UTC.
const now = new Date("2026-12-25T03:00:00.000Z");

describe("isAfterDelivery", () => {
  it("compares with the whole delivery day of Santo Domingo", () => {
    const order = { status: "in_Delivered", delivery_date: "2026-12-23" };
    expect(isAfterDelivery(order, "2026-12-24T03:59:00Z")).toBe(false);
    expect(isAfterDelivery(order, "2026-12-24T04:01:00Z")).toBe(true);
    expect(isAfterDelivery({ delivery_date: null }, "2026-12-24T04:01:00Z")).toBe(false);
    expect(isAfterDelivery(order, null)).toBe(false);
  });
});

describe("order stage", () => {
  it.each([
    ["Pending", "sales", "Nueva"],
    ["in_Design", "design", "En diseño"],
    ["in_Quote", "quote", "En caja"],
    ["in_Production", "production", "En producción"],
    ["in_Termination", "production", "En terminación"],
    ["in_Completed", "delivery", "Completada"],
    ["in_Delivered", "delivery", "Entregada"],
    ["Cancelled", "cancelled", "Cancelada"],
    ["in_design", "design", "En diseño"],
  ])("shows %s as %s / %s", (status, stage, title) => {
    expect(getOrderStage(status)).toEqual({ stage, title });
  });

  it.each([
    ["an internal order Diseño sent back to Sales", { status: "Pending", order_design_type: "INTERNAL_DESING" }, true],
    ["an external order Caja sent back", { status: "Pending", order_design_type: "EXTERNAL_DESING" }, true],
    ["an internal order Caja sent back to Diseño", { status: "in_Design", order_design_type: "INTERNAL_DESING" }, true],
    ["an old order without design type", { status: "in_Design", order_design_type: null }, true],
    ["an external order in Design", { status: "in_Design", order_design_type: "EXTERNAL_DESING" }, false],
    ["an order that already moved on", { status: "in_Quote", order_design_type: "INTERNAL_DESING" }, false],
  ])("says whether it was returned: %s", (_name, order, expected) => {
    expect(isOrderReturned({ ...order, return_reason: "Falta la medida" })).toBe(expected);
    expect(isOrderReturned({ ...order, return_reason: "   " })).toBe(false);
    expect(isOrderReturned({ ...order, return_reason: null })).toBe(false);
  });

  it("does not blame Caja for an order that may come from Diseño", () => {
    expect(getOrderReturnTitle({ status: "Pending", order_design_type: "INTERNAL_DESING" })).toBe("Devuelta a Ventas");
    expect(getOrderReturnTitle({ status: "Pending", order_design_type: "INTERNAL_DESING" }, true)).toBe("Devuelta por Caja");
    expect(getOrderReturnTitle({ status: "Pending", order_design_type: "EXTERNAL_DESING" })).toBe("Devuelta por Caja");
    expect(getOrderReturnTitle({ status: "in_Design", order_design_type: "INTERNAL_DESING" })).toBe("Devuelta por Caja");
  });

  it("writes days as people say them, on the shop's calendar", () => {
    expect(getOrderCreatedLabel({ created_at: "2026-12-25T01:00:00.000Z" }, now)).toBe("hoy");
    expect(getOrderCreatedLabel({ created_at: "2026-12-23T15:00:00.000Z" }, now)).toBe("ayer");
    expect(getOrderCreatedLabel({ created_at: "2026-12-10T15:00:00.000Z" }, now)).toBe("10 dic");
    expect(getOrderCreatedLabel({ created_at: "2025-12-10T15:00:00.000Z" }, now)).toBe("10 dic 2025");
    expect(getOrderCreatedLabel({}, now)).toBe("");
  });

  it("marks a delivery as late only while the order is open", () => {
    expect(getOrderDelivery({ status: "in_Production", delivery_date: "2026-12-23" }, now)).toEqual({ label: "ayer", longLabel: "Ayer, 23 de diciembre", late: true });
    expect(getOrderDelivery({ status: "in_Production", delivery_date: "2026-12-24" }, now)).toEqual({ label: "hoy", longLabel: "Hoy, 24 de diciembre", late: false });
    expect(getOrderDelivery({ status: "in_Design", delivery_date: "2026-12-29" }, now).longLabel).toBe("Martes 29 de diciembre");
    expect(getOrderDelivery({ status: "in_Delivered", delivery_date: "2026-12-23" }, now).late).toBe(false);
    expect(getOrderDelivery({ status: "Cancelled", delivery_date: "2026-12-23" }, now).late).toBe(false);
    expect(getOrderDelivery({ status: "Pending", delivery_date: null }, now)).toEqual({ label: "por definir", longLabel: "Por definir", late: false });
  });

  it("shortens the id to the number people see", () => {
    expect(getOrderCode({ id: "9f3a21b0-1111-4111-8111-111111111111" })).toBe("#9F3A21B0");
  });
});

describe("pages of the list", () => {
  it("keeps every order exactly once when page 1 holds the create card", () => {
    const options = { pageSize: 12, reserveFirstSlot: true, total: 38 };
    const windows = [1, 2, 3, 4].map((page) => getPageWindow({ ...options, page }));
    expect(windows).toEqual([
      { page: 1, totalPages: 4, offset: 0, limit: 11 },
      { page: 2, totalPages: 4, offset: 11, limit: 12 },
      { page: 3, totalPages: 4, offset: 23, limit: 12 },
      { page: 4, totalPages: 4, offset: 35, limit: 12 },
    ]);
  });

  it("answers with the last page that exists, and page 1 for anything invalid", () => {
    expect(getPageWindow({ page: 9, pageSize: 10, total: 21 })).toEqual({ page: 3, totalPages: 3, offset: 20, limit: 10 });
    for (const page of [0, -3, "x", null, Number.NaN]) expect(getPageWindow({ page, pageSize: 10, total: 21 }).page).toBe(1);
    expect(getPageWindow({ page: 1, pageSize: 10, total: 0 }).totalPages).toBe(1);
  });

  it("offers a new order only on the whole list: 11 cards and that one, or 10 rows below it", () => {
    const filters = SELLER_FILTER_DEFAULTS;
    expect(getSellerPageOptions({ viewMode: "cards", search: "", filters })).toEqual({ pageSize: 12, reserveFirstSlot: true, showCreate: true });
    expect(getSellerPageOptions({ viewMode: "table", search: "", filters })).toEqual({ pageSize: 10, reserveFirstSlot: false, showCreate: true });
    expect(getSellerPageOptions({ viewMode: "cards", search: "", filters: { ...filters, archive: "active" } }).showCreate).toBe(true);
    expect(getSellerPageOptions({ viewMode: "cards", search: "ana", filters })).toEqual({ pageSize: 12, reserveFirstSlot: false, showCreate: false });
    expect(getSellerPageOptions({ viewMode: "cards", search: "", filters: { ...filters, status: "Pending" } }).showCreate).toBe(false);
  });

  it("fills four rows with the cards that fit side by side, and twelve on a phone", () => {
    const sizeWith = (columns) => getSellerPageOptions({ viewMode: "cards", columns, search: "", filters: SELLER_FILTER_DEFAULTS }).pageSize;
    expect([null, 1, 2, 4, 5, 7].map(sizeWith)).toEqual([12, 12, 8, 16, 20, 28]);
    expect(getSellerPageOptions({ viewMode: "table", columns: 7, search: "", filters: SELLER_FILTER_DEFAULTS }).pageSize).toBe(10);
  });

  it("finds the page that keeps an order in sight when the page size changes", () => {
    for (const layout of [{ pageSize: 16, reserveFirstSlot: true }, { pageSize: 28, reserveFirstSlot: true }, { pageSize: 10 }]) {
      for (const offset of [0, 14, 15, 27, 39, 100]) {
        const { offset: start, limit } = getPageWindow({ ...layout, page: getPageOfOffset({ ...layout, offset }) });
        expect(offset).toBeGreaterThanOrEqual(start);
        expect(offset).toBeLessThan(start + limit);
      }
    }
  });
});

describe("client WhatsApp link", () => {
  it("adds the country code only to local numbers and refuses incomplete ones", () => {
    expect(buildClientWhatsAppUrl("(809) 555-0100")).toBe("https://wa.me/18095550100");
    expect(buildClientWhatsAppUrl("+1 829 555 0100")).toBe("https://wa.me/18295550100");
    expect(buildClientWhatsAppUrl("555-0100")).toBeNull();
    expect(buildClientWhatsAppUrl(null)).toBeNull();
  });
});
