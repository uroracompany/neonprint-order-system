import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  countDesignerGridColumns,
  getDesignerCardPage,
  getOrderCardPage,
  getResponsiveCardPaginationWindow,
} from "../utils/designerCardPagination";

const designerPage = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const designerStyles = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");

describe("Designer card pagination", () => {
  it.each([1, 2, 3, 4, 5, 6, 8, 10])("uses four rows for %i grid columns", (columns) => {
    const gridColumns = Array.from({ length: columns }, () => "250px").join(" ");
    const { totalPages, pageItems } = getDesignerCardPage(
      Array.from({ length: columns * 4 }, (_, index) => index),
      1,
      countDesignerGridColumns(gridColumns),
    );

    expect(pageItems).toHaveLength(columns * 4 - 1);
    expect(totalPages).toBe(2);
  });

  it("reserves one first-page cell for creation and fills later pages", () => {
    const orders = Array.from({ length: 13 }, (_, index) => `order-${index + 1}`);

    expect(getDesignerCardPage(orders, 1, 3)).toMatchObject({
      page: 1,
      totalPages: 2,
      pageItems: orders.slice(0, 11),
      showCreateTile: true,
    });
    expect(getDesignerCardPage(orders, 2, 3)).toMatchObject({
      page: 2,
      totalPages: 2,
      pageItems: orders.slice(11),
      showCreateTile: false,
    });
  });

  it("shares the responsive page calculation with Caja without reserving a creation tile", () => {
    const orders = Array.from({ length: 25 }, (_, index) => `order-${index + 1}`);

    expect(getOrderCardPage(orders, 1, 3)).toMatchObject({
      page: 1,
      totalPages: 3,
      pageItems: orders.slice(0, 12),
      showCreateTile: false,
    });
    expect(getOrderCardPage(orders, 3, 3)).toMatchObject({
      page: 3,
      pageItems: orders.slice(24),
      showCreateTile: false,
    });
    expect(getDesignerCardPage(orders, 1, 3).pageItems).toHaveLength(11);
  });

  it("keeps the create tile on an empty successful first page", () => {
    expect(getDesignerCardPage([], 1, 4)).toEqual({
      page: 1,
      totalPages: 1,
      pageItems: [],
      showCreateTile: true,
    });
  });

  it("clamps an invalid page after the grid gets wider", () => {
    const orders = Array.from({ length: 25 }, (_, index) => index);

    expect(getDesignerCardPage(orders, 3, 5)).toMatchObject({
      page: 2,
      totalPages: 2,
      pageItems: orders.slice(19),
      showCreateTile: false,
    });
  });

  it("computes exact contiguous server windows for first and later pages", () => {
    expect(getResponsiveCardPaginationWindow(1, 3, 13)).toEqual({
      page: 1,
      totalPages: 2,
      pageSize: 11,
      offset: 0,
    });
    expect(getResponsiveCardPaginationWindow(2, 3, 13)).toEqual({
      page: 2,
      totalPages: 2,
      pageSize: 12,
      offset: 11,
    });
    expect(getResponsiveCardPaginationWindow(9, 2, 20)).toEqual({
      page: 3,
      totalPages: 3,
      pageSize: 8,
      offset: 15,
    });
  });

  it("counts tracks from the browser's computed grid template", () => {
    expect(countDesignerGridColumns("250px 250px 250px 250px")).toBe(4);
    expect(countDesignerGridColumns(Array.from({ length: 10 }, () => "250px").join(" "))).toBe(10);
    expect(countDesignerGridColumns("250px")).toBe(1);
    expect(countDesignerGridColumns("")).toBe(0);
  });

  it("observes the card grid, wires the create tile, and keeps table pages at fifteen", () => {
    expect(designerPage).toContain("new ResizeObserver(updateColumnCount)");
    expect(designerPage).toContain("window.getComputedStyle(grid).gridTemplateColumns");
    expect(designerPage).toContain("ref={cardGridRef}");
    expect(designerPage).toContain("{cardPage.showCreateTile && (");
    // Stage 1A: the create tile is the shared workbench tile, wired to the create modal.
    expect(designerPage).toContain("<WorkbenchCreateTile onCreate={() => setShowCreate(true)} />");
    expect(readFileSync(resolve("src/components/workbench/OrderWorkbenchCard.jsx"), "utf8")).toContain('<button type="button" className="ps-order-create-tile" onClick={onCreate}>');
    expect(designerPage).toContain("{filteredOrders.length === 0 && (");
    expect(designerPage).toContain('open={showCreate}');
    expect(designerPage).toContain("const PER_PAGE = 15;");
    expect(designerPage).toContain("filteredOrders.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE)");
    expect(designerPage).toContain('className="pd-card-pagination"');
    expect(designerPage).toContain("const previousCardGridColumnsRef = useRef(1);");
    expect(designerPage).toContain("currentPage > cardPage.totalPages ? cardPage.totalPages : currentPage");
    expect(designerPage).toContain("setFilterStatus(v); setPage(1)");
    expect(designerPage).toContain("setFilterClient(v); setPage(1)");
    expect(designerStyles).toMatch(/\.ps-cards-grid\s*\{[^}]*repeat\(auto-fill,\s*minmax\(min\(264px,\s*100%\),\s*1fr\)\)[^}]*justify-content:\s*start/s);
    const gridRule = designerStyles.match(/\.ps-cards-grid\s*\{([^}]*)\}/)?.[1] || "";
    expect(gridRule).toContain("minmax(min(264px, 100%), 1fr)");
    expect(designerStyles).toMatch(/@media\s*\(max-width:\s*768px\)\s*\{\s*\.pd-root\s+\.ps-cards-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(264px,\s*100%\),\s*1fr\)\)/s);
  });

  it("uses a full blue dashed border and keeps the blue subtitle without tile motion", () => {
    const tileRule = designerStyles.match(/\.ps-order-create-tile\s*\{([^}]*)\}/)?.[1] || "";
    const subtitleRule = designerStyles.match(/\.ps-order-create-tile\s*>\s*span:last-child\s*\{([^}]*)\}/)?.[1] || "";

    expect(tileRule).toMatch(/border:\s*2px\s+dashed\s+#1d4ed8/i);
    expect(tileRule).not.toMatch(/border-left-color|border-right-color/i);
    expect(tileRule).not.toMatch(/transition:\s*transform/i);
    expect(designerStyles).not.toMatch(/\.ps-order-create-tile:hover\s*\{[^}]*transform\s*:/is);
    expect(designerStyles).not.toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.ps-order-create-tile:hover\s*\{[^}]*transform\s*:/i);
    expect(subtitleRule).toMatch(/color:\s*#1d4ed8/i);
    expect(subtitleRule).toMatch(/font-weight:\s*600/i);
  });
});
