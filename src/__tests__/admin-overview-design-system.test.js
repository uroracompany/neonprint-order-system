import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const dashboard = readFileSync(resolve("src/pages/dashboard.jsx"), "utf8");

describe("Admin workbench structure", () => {
  it("uses the shared top bar and exactly eight sections, without the sidebar", () => {
    const sections = dashboard.slice(dashboard.indexOf("const ADMIN_SECTIONS = ["), dashboard.indexOf("];", dashboard.indexOf("const ADMIN_SECTIONS = [")));
    expect([...sections.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]))
      .toEqual(["Inicio", "Órdenes", "Facturas", "Créditos", "Clientes", "Materiales", "Producción", "Equipo"]);
    expect(dashboard).toContain("<WorkbenchTopbar");
    expect(dashboard).toContain("<WorkbenchSectionNav");
    expect(dashboard).not.toContain("<Sidebar");
  });

  it("composes Inicio from its own module, without the old Resumen and KPI views", () => {
    expect(dashboard).toContain("<AdminHomeModule");
    expect(dashboard).not.toContain("KPIModule");
    expect(dashboard).not.toContain("pa-overview");
    expect(dashboard).not.toContain("Gestionar órdenes");
  });
});
