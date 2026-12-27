import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(resolve(file), "utf8");

describe("contrato de UX integrada", () => {
  it("mantiene una carcasa de asignación accesible y evita el contexto duplicado", () => {
    const frame = read("src/components/workbench/BoardWindow.jsx");

    expect(frame).toContain("useModalLayer({ open: true");
    expect(frame).toContain('aria-modal="true"');
    for (const file of ["ui/AssignModal", "orders/ProductionAssignmentModal", "workbench/ConfirmWindow"]) {
      const source = read(`src/components/${file}.jsx`);
      expect(source).toContain("<BoardWindow");
      expect(source).not.toContain("style={{");
    }
  });

  it("ejecuta la normalización operativa después de la canónica y conserva variantes de Producción", () => {
    const migration = read("supabase/migrations/20260926212712_normalize_operational_notification_presentation.sql");

    expect(migration).toContain("trg_zz_normalize_operational_notification_presentation");
    expect(migration).toContain("trg_normalize_order_success_notification");
    expect(migration).toContain("else 'production_assignment' end");
    expect(migration).toContain("jsonb_build_object('variant', 'production_reassignment')");
  });
});
