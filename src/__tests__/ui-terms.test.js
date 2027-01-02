import { describe, expect, it } from "vitest";
import { formatUiTerms } from "../utils/constants";

describe("UI terminology", () => {
  it("maps visible delivery text to Entrega", () => {
    expect(formatUiTerms("delivery")).toBe("Entrega");
    expect(formatUiTerms("Delivery")).toBe("Entrega");
  });

  it("maps old visible quote wording to Control de caja", () => {
    expect(formatUiTerms("Orden en cotización")).toBe("Orden en Control de caja");
    expect(formatUiTerms("Cotizador asignado")).toBe("Responsable de Control de caja asignado");
  });
});
