import { describe, expect, it } from "vitest";
import { formatUiTerms } from "../utils/constants";

describe("UI terminology", () => {
  it("maps visible delivery text to Entrega", () => {
    expect(formatUiTerms("delivery")).toBe("Entrega");
    expect(formatUiTerms("Delivery")).toBe("Entrega");
  });

  it("maps old visible quote wording to Caja", () => {
    expect(formatUiTerms("Orden en cotización")).toBe("Orden en Caja");
    expect(formatUiTerms("Cotizador asignado")).toBe("Responsable de caja asignado");
  });
});
