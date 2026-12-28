import { describe, expect, it } from "vitest";
import { validateImage } from "../utils/imageValidation";

const file = (name, type, size = 1000) => ({ name, type, size });

describe("validateImage", () => {
  it("pide un archivo", async () => {
    expect((await validateImage(null)).isValid).toBe(false);
  });

  it("rechaza lo que pesa más de 10MB", async () => {
    const result = await validateImage(file("foto.jpg", "image/jpeg", 10 * 1024 * 1024 + 1));
    expect(result.isValid).toBe(false);
    expect(result.error).toContain("Máximo permitido: 10MB");
  });

  it("rechaza BMP, SVG y PDF", async () => {
    for (const bad of [file("a.bmp", "image/bmp"), file("a.svg", "image/svg+xml"), file("a.pdf", "application/pdf")]) {
      expect((await validateImage(bad)).error).toContain("Formato no soportado");
    }
  });

  it("acepta HEIC de un iPhone, aunque el navegador no lo pueda mostrar", async () => {
    expect(await validateImage(file("foto.heic", "image/heic"))).toEqual({ isValid: true, previewAvailable: false });
  });
});
