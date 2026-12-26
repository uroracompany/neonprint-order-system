import { describe, expect, it } from "vitest";
import { countDesignerGridColumns } from "../utils/designerCardPagination";

describe("columns of order cards", () => {
  it("counts the columns that the browser drew", () => {
    expect(countDesignerGridColumns("250px 250px 250px")).toBe(3);
    expect(countDesignerGridColumns("none")).toBe(0);
    expect(countDesignerGridColumns(undefined)).toBe(0);
  });
});
