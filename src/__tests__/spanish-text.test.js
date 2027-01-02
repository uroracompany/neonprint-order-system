import { describe, expect, it } from "vitest";
import { fixSpanishAccents } from "../utils/spanishText";
import { formatUiTerms } from "../utils/constants";
import { toUserMessage } from "../utils/userFacingError";

describe("Spanish accents in server texts (F1-18 / F2-03)", () => {
  it("adds the accent to words that are never correct without it", () => {
    expect(fixSpanishAccents("Orden en produccion")).toBe("Orden en producción");
    expect(fixSpanishAccents("La orden fue devuelta desde Caja y requiere revision.")).toBe("La orden fue devuelta desde Caja y requiere revisión.");
    expect(fixSpanishAccents("La orden no esta disponible en Diseno.")).toBe("La orden no está disponible en Diseño.");
    expect(fixSpanishAccents("Solo archivos en terminacion pueden volver a produccion.")).toBe("Solo archivos en terminación pueden volver a producción.");
    expect(fixSpanishAccents("Selecciona un area de produccion activa.")).toBe("Selecciona un área de producción activa.");
    expect(fixSpanishAccents("Las asignaciones de produccion son invalidas.")).toBe("Las asignaciones de producción son inválidas.");
    expect(fixSpanishAccents("Esta orden no esta en un estado valido.")).toBe("Esta orden no está en un estado válido.");
    expect(fixSpanishAccents("Falta los archivos")).toBe("Faltan los archivos");
    expect(fixSpanishAccents("Solo caja o admin pueden enviar ordenes a produccion.")).toBe("Solo caja o admin pueden enviar órdenes a producción.");
  });

  it("leaves correct Spanish, identifiers and non-text values alone", () => {
    expect(fixSpanishAccents("Esta orden está lista.")).toBe("Esta orden está lista.");
    expect(fixSpanishAccents("production_area_code")).toBe("production_area_code");
    expect(fixSpanishAccents("Producción y terminación")).toBe("Producción y terminación");
    expect(fixSpanishAccents("")).toBe("");
    expect(fixSpanishAccents(null)).toBe(null);
  });

  it("is applied to notification texts and to business errors shown to users", () => {
    expect(formatUiTerms("Enviada a cotizacion · Orden en produccion")).toBe("Enviada a Control de caja · Orden en producción");
    expect(toUserMessage({ message: "La orden no esta disponible para entrega" }).message).toBe("La orden no está disponible para entrega");
  });
  it("fixes the status sentences and order codes the server writes (day 6 regression)", () => {
    expect(fixSpanishAccents("La orden de Cliente Demo Uno cambio de En terminacion a Completada.")).toBe("La orden de Cliente Demo Uno cambió de En terminación a Completada.");
    expect(fixSpanishAccents("La orden de Cliente Demo Uno cambio de Completada a Entregada.")).toBe("La orden de Cliente Demo Uno cambió de Completada a Entregada.");
    expect(fixSpanishAccents("La orden de Cliente Demo Uno paso a Produccion.")).toBe("La orden de Cliente Demo Uno pasó a Producción.");
    expect(fixSpanishAccents("La orden de Cliente Demo Uno esta lista para entrega.")).toBe("La orden de Cliente Demo Uno está lista para entrega.");
    expect(fixSpanishAccents("La orden #934802ad fue enviada a Producción.")).toBe("La orden #934802AD fue enviada a Producción.");
    expect(fixSpanishAccents("Solicita un cambio de material antes de enviar.")).toBe("Solicita un cambio de material antes de enviar.");
    expect(fixSpanishAccents("Revisa esta lista de archivos.")).toBe("Revisa esta lista de archivos.");
    expect(fixSpanishAccents("Color #ffcc00 en el diseño")).toBe("Color #ffcc00 en el diseño");
  });

  it("speaks of Control de caja, not quoting, in the assignment notice", () => {
    expect(formatUiTerms("Nueva orden para cotizar")).toBe("Nueva orden en Control de caja");
    expect(formatUiTerms("Se te ha asignado una nueva orden para cotizar.")).toBe("Se te ha asignado una nueva orden en Control de caja.");
  });
});
