import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/pages/page-designer.jsx", "utf8").replace(/\r\n/g, "\n");

describe("Designer 'Enviar a Producción' action while the order is in Caja", () => {
  it("is shown for the assigned designer in Caja and disabled until production can be routed", () => {
    expect(page).toContain("const showProductionAction = Boolean(");
    expect(page).toContain("isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)");
    expect(page).toContain("{showProductionAction && (");
    expect(page).toContain("disabled={!canRouteToProduction || productionActionLoading}");
  });

  it("explains what is missing instead of hiding the button", () => {
    expect(page).toContain("Esperando que Caja registre el pago.");
    expect(page).toContain("Esperando que Caja autorice el envío a producción.");
    expect(page).toContain("Asigna el área de producción a todos los archivos.");
    expect(page).toContain('id="designer-send-to-production-requirements"');
  });
});
