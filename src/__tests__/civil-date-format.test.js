import { describe, expect, it } from "vitest";
import { toDisplayDate } from "../utils/constants";

// Regresion: delivery_date es una fecha de calendario ("YYYY-MM-DD"). new Date("2026-12-20")
// es medianoche UTC y en zonas con offset negativo mostraba el dia anterior (19 dic).
describe("fechas de calendario (sin hora)", () => {
  it("conserva el dia guardado en la zona horaria actual", () => {
    const date = toDisplayDate("2026-12-20");
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(20);
  });

  it("no altera los instantes con hora (timestamps)", () => {
    const iso = "2026-12-20T15:30:00.000Z";
    expect(toDisplayDate(iso).getTime()).toBe(new Date(iso).getTime());
  });

  it("no inventa un dia para fechas imposibles y mantiene el fallback", () => {
    expect(Number.isNaN(toDisplayDate("2026-02-31").getTime())).toBe(true);
  });
});
