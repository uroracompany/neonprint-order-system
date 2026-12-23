import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const dashboard = readFileSync(resolve("src/pages/dashboard.jsx"), "utf8");

describe("Admin workbench structure", () => {
  it("uses the shared top bar and exactly six sections, without the sidebar", () => {
    const sections = dashboard.slice(dashboard.indexOf("const ADMIN_SECTIONS = ["), dashboard.indexOf("const ADMIN_HOME_VIEWS"));
    expect([...sections.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]))
      .toEqual(["Inicio", "Órdenes", "Créditos", "Clientes", "Materiales", "Equipo"]);
    expect(dashboard).toContain("<WorkbenchTopbar");
    expect(dashboard).toContain("<WorkbenchSectionNav");
    expect(dashboard).not.toContain("<Sidebar");
  });

  it("keeps Inicio free of shortcuts and counters that repeat the navigation", () => {
    expect(dashboard).not.toContain("pa-overview-banner-badges");
    expect(dashboard).not.toContain("pa-overview-quick-actions");
    expect(dashboard).not.toContain("Gestionar órdenes");
  });
});
