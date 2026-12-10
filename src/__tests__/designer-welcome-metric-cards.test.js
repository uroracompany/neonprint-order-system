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
  it("greets the current designer above the metrics without changing metric semantics", () => {
    const dashboardStart = page.indexOf('{activeTab === "dashboard" && (');
    const dashboard = page.slice(dashboardStart, page.indexOf("</main>", dashboardStart));
    const greetingIndex = dashboard.indexOf('className="pd-dashboard-welcome"');
    const metricsIndex = dashboard.indexOf('className="pd-metrics"');
    expect(greetingIndex).toBeGreaterThanOrEqual(0);
    expect(metricsIndex).toBeGreaterThan(greetingIndex);
    expect(dashboard).toContain("Bienvenido,");
    expect(dashboard).toContain("{displayName}");
    expect(dashboard).toContain("Aquí tienes el resumen de tus órdenes de diseño.");
    expect(page).toContain('<div className="pd-metric-copy">');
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
    expect(css).toMatch(/@media\s*\(max-width:\s*1100px\)[\s\S]*?\.pd-metrics\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/@media\s*\(max-width:\s*560px\)[\s\S]*?\.pd-metrics\s*\{[^}]*grid-template-columns:\s*1fr/);
  });
});

