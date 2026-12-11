import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const dashboardStart = page.indexOf('{activeTab === "dashboard" && (');
const dashboard = page.slice(dashboardStart, page.indexOf("</main>", dashboardStart));

describe("Designer dashboard recent orders removal", () => {
  it("does not render recent-order cards or their dedicated loading skeleton", () => {
    expect(dashboard).not.toContain("pd-recent-section");
    expect(dashboard).not.toContain("pd-recent-order-grid");
    expect(page).not.toContain("DESIGNER_RECENT_ORDER_LIMIT");
    expect(page).not.toContain("DesignerRecentOrderCardsSkeleton");
  });

  it("keeps the filter card separate and above the workbench card", () => {
    const ordersSection = dashboard.slice(dashboard.indexOf('<section className="pq-section pd-dashboard-orders">'));
    const toolbar = ordersSection.indexOf('<div className="pp-filters">');
    const workbench = ordersSection.indexOf('<div className={`pp-workbench-panel');
    expect(toolbar).toBeGreaterThanOrEqual(0);
    expect(workbench).toBeGreaterThan(toolbar);
    expect(ordersSection.slice(toolbar, workbench)).toMatch(/<\/div>\s*$/);
    expect(ordersSection.slice(workbench)).not.toContain('className="pp-filters"');
    expect((ordersSection.match(/className="pp-filters"/g) || [])).toHaveLength(1);
    const filterCard = ordersSection.slice(toolbar, workbench);
    const workbenchHeading = ordersSection.slice(workbench, ordersSection.indexOf('<div className="pp-workbench-body">', workbench));
    expect(filterCard).toContain('<div className="pp-workbench-tabs"');
    ["setFilterArchive(\"all\")", "setFilterArchive(\"active\")", "setFilterArchive(\"archived\")", "setFilterArchive(\"cancelled\")", "setFilterArchive(\"returned\")"]
      .forEach((control) => expect(filterCard).toContain(control));
    expect(workbenchHeading).not.toContain('<div className="pp-workbench-tabs"');
    expect(workbenchHeading).toContain('onClick={() => setViewMode("table")}');
    expect(workbenchHeading).toContain('onClick={() => setViewMode("cards")}');
  });
});
