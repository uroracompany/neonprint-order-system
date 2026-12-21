import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/pages/pages-seller.jsx", "utf8");

const getActionContainerContents = (className) => {
  const marker = `<div className="${className}"`;
  const containers = [];
  let searchFrom = 0;

  while (true) {
    const start = page.indexOf(marker, searchFrom);
    if (start === -1) break;

    const openingEnd = page.indexOf(">", start) + 1;
    const closingStart = page.indexOf("</div>", openingEnd);
    expect(openingEnd).toBeGreaterThan(0);
    expect(closingStart).toBeGreaterThan(openingEnd);
    containers.push(page.slice(openingEnd, closingStart));
    searchFrom = closingStart + "</div>".length;
  }

  return containers;
};

describe("Sales order View Details action order", () => {
  it("places the existing eye action first in recent, table, and card records", () => {
    const tableContainers = getActionContainerContents("table-actions");
    // Stage 1B: cards use the shared workbench card, whose actions always start with "Ver orden".
    // ADR 0008 stage 4: the actions live with the base WorkbenchCard (re-exported by OrderWorkbenchCard).
    const card = readFileSync("src/components/workbench/WorkbenchCard.jsx", "utf8");
    const cardActions = card.slice(card.indexOf("export function WorkbenchCardActions"));
    expect(cardActions.indexOf('className="card-action-btn view-text"')).toBeLessThan(cardActions.indexOf("{children}"));
    expect(page).toContain("<WorkbenchCardActions onView={() => handleViewOrder(o)}>");

    expect(tableContainers).toHaveLength(1);

    for (const contents of tableContainers) {
      const firstAction = contents.trimStart();
      expect(firstAction).toMatch(/^<button className="(?:table|card)-action-btn view"/);
      expect(firstAction.slice(0, firstAction.indexOf("</button>") + "</button>".length)).toContain("<Icons.Eye />");
    }
  });
});
