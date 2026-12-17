import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const css = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `Expected CSS rule ${selector}`).not.toBeNull();
  return match[1];
}

describe("Designer dashboard welcome and metric cards", () => {
  it("keeps the metric semantics (the welcome banner was removed from the dashboard)", () => {
    const dashboardStart = page.indexOf('{activeTab === "dashboard" && (');
    const dashboard = page.slice(dashboardStart, page.indexOf("</main>", dashboardStart));
    expect(dashboard).not.toContain('className="pd-dashboard-welcome"');
    expect(dashboard).toContain('className="pd-metrics"');
    // Stage 1A: the metric card markup lives in the shared workbench primitives.
    expect(readFileSync("src/components/workbench/WorkbenchPrimitives.jsx", "utf8")).toContain('<div className="pd-metric-copy">');
    expect(page).toContain("WorkbenchMetricCard as MetricCard");
    expect(page).toContain('label: "Órdenes activas"');
    expect(page).toContain('label: "En caja"');
    expect(page).toContain('label: "Devueltas"');
    expect(page).toContain('label: "En producción"');
  });

  it("uses the New Order blue for the date and lays metric cards out horizontally", () => {
    expect(rule(".pd-page-date")).toMatch(/color:\s*#60a5fa/i);
    expect(rule(".pd-topbar .ps-topbar-new-inner")).toMatch(/background:\s*#1d4ed8/i);
    expect(rule(".pd-metric-card")).toMatch(/display:\s*flex/);
    expect(rule(".pd-metric-icon")).toMatch(/margin:\s*0/);
    expect(rule(".pd-metrics")).toMatch(/repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
    // F1-16: one compact row of four on tablets; two columns only below 700px.
    expect(css).toMatch(/@media\s*\(max-width:\s*1100px\)[\s\S]*?\.pd-metrics\s*\{[^}]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/@media\s*\(max-width:\s*700px\)\s*\{\s*\.pd-metrics\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/@media\s*\(max-width:\s*560px\)[\s\S]*?\.pd-metrics\s*\{[^}]*grid-template-columns:\s*1fr/);
  });
});

