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
    // Stage 1A: the filter card is the shared WorkbenchFilters, placed before the workbench panel.
    const toolbar = ordersSection.indexOf("<WorkbenchFilters");
    const workbench = ordersSection.indexOf('<div className={`pp-workbench-panel');
    expect(toolbar).toBeGreaterThanOrEqual(0);
    expect(workbench).toBeGreaterThan(toolbar);
    expect(ordersSection.slice(toolbar, workbench)).toMatch(/<\/WorkbenchFilters>\s*$/);
    expect(ordersSection.slice(workbench)).not.toContain("<WorkbenchFilters");
    expect((ordersSection.match(/<WorkbenchFilters\b/g) || [])).toHaveLength(1);
    const filterCard = ordersSection.slice(toolbar, workbench);
    const workbenchHeading = ordersSection.slice(workbench, ordersSection.indexOf('<div className="pp-workbench-body">', workbench));
    expect(readFileSync(resolve("src/components/workbench/WorkbenchFilters.jsx"), "utf8")).toContain("<WorkbenchCategoryTabs");
    expect(readFileSync(resolve("src/components/workbench/WorkbenchCategoryTabs.jsx"), "utf8")).toContain('"pp-workbench-tabs"');
    ["id: \"all\"", "id: \"active\"", "id: \"archived\"", "id: \"cancelled\"", "id: \"returned\""]
      .forEach((category) => expect(filterCard).toContain(category));
    expect(workbenchHeading).not.toContain('<div className="pp-workbench-tabs"');
    expect(workbenchHeading).toContain("<WorkbenchViewToggle mode={viewMode} onChange={setViewMode} />");
  });
});
