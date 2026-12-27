import { describe, expect, it } from "vitest";
import { getOrderFiles, getReferenceImages } from "../utils/orderAssets";

describe("orderAssets reference_images", () => {
  it("normaliza valores vacios", () => {
    expect(getReferenceImages({ reference_images: null })).toEqual([]);
    expect(getReferenceImages({ reference_images: undefined })).toEqual([]);
    expect(getReferenceImages({ reference_images: "" })).toEqual([]);
  });

  it("normaliza JSONB array de URLs", () => {
    const refs = ["https://example.com/ref1.jpg", "https://example.com/ref2.png"];
    expect(getReferenceImages({ reference_images: refs })).toEqual(refs);
  });

  it("normaliza JSON string legado", () => {
    const refs = ["https://example.com/ref1.jpg", "https://example.com/ref2.png"];
    expect(getReferenceImages({ reference_images: JSON.stringify(refs) })).toEqual(refs);
  });

  it("normaliza URL directa y objeto con url", () => {
    expect(getReferenceImages({ reference_images: "https://example.com/ref.jpg" })).toEqual(["https://example.com/ref.jpg"]);
    expect(getReferenceImages({ reference_images: { url: "https://example.com/ref.jpg" } })).toEqual(["https://example.com/ref.jpg"]);
  });

  it("mantiene archivos de diseno separados de imagenes de referencia", () => {
    const order = {
      order_file_url: JSON.stringify(["https://example.com/design.pdf"]),
      reference_images: ["https://example.com/ref.jpg"],
    };

    expect(getOrderFiles(order)).toEqual(["https://example.com/design.pdf"]);
    expect(getReferenceImages(order)).toEqual(["https://example.com/ref.jpg"]);
  });
});
