import { describe, expect, it } from "vitest";
import { countDesignerGridColumns, getOrderCardPage } from "../utils/designerCardPagination";

describe("pages of order cards", () => {
  it("counts the columns that the browser drew", () => {
    expect(countDesignerGridColumns("250px 250px 250px")).toBe(3);
    expect(countDesignerGridColumns("none")).toBe(0);
    expect(countDesignerGridColumns(undefined)).toBe(0);
  });

  it("fills four rows and leaves the rest for the next page", () => {
    const orders = Array.from({ length: 13 }, (_, index) => index);
    expect(getOrderCardPage(orders, 1, 3)).toEqual({ page: 1, totalPages: 2, pageItems: orders.slice(0, 12) });
    expect(getOrderCardPage(orders, 2, 3)).toEqual({ page: 2, totalPages: 2, pageItems: [12] });
  });

  it("goes back to the last page when the screen gets wider, and has one page when there is nothing", () => {
    const orders = Array.from({ length: 13 }, (_, index) => index);
    expect(getOrderCardPage(orders, 9, 6).page).toBe(1);
    expect(getOrderCardPage(null, 1, 3)).toEqual({ page: 1, totalPages: 1, pageItems: [] });
  });
});
