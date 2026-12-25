import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(resolve(file), "utf8");

describe("contrato de UX integrada", () => {
  it("usa el copy visible de imagen de orden de trabajo sin renombrar los identificadores técnicos", () => {
    const files = [
      "src/components/orders/CreateOrderModal.jsx",
      "src/components/orders/EditOrderModal.jsx",
      "src/components/orders/AdminManageFilesModal.jsx",
      "src/components/orders/OrderDetailModal.jsx",
      "src/components/orders/SemiAdminOperationalPanel.jsx",
      "src/pages/dashboard.jsx",
      "src/pages/page-designer.jsx",
      "src/pages/page-quote.jsx",
      "src/pages/page-production.jsx",
      "src/pages/page-delivery.jsx",
    ].map(read).join("\n");

    expect(files).toContain("Imagen de orden de trabajo");
    expect(files).toContain("Subir imagen de orden de trabajo");
    expect(files).toContain("Cambiar imagen de orden de trabajo");
    expect(files).toContain("Reemplazar imagen de orden de trabajo");
    expect(files).not.toContain('buttonLabel="Subir preview"');
    expect(files).not.toContain('buttonLabel="Cambiar preview"');
    expect(files).not.toContain('alt="Preview"');
    expect(files).toContain('preview_image');
    expect(files).toContain('order-previews');
  });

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
