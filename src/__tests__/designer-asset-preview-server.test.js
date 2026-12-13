import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  createDesignerPreviewBuffer,
  getDesignerPreviewObjectPath,
  isCanonicalOrderAssetObjectKey,
  isDesignerBrowserPdf,
  isDesignerPreviewObjectPath,
  isDesignerPreviewableRaster,
} from "../../server/order-asset-preview.js";

const orderId = "11111111-1111-4111-8111-111111111111";

describe("Designer asset preview server helpers", () => {
  it("recognizes supported raster assets and browser-native PDFs only from order design assets", () => {
    const tiff = {
      order_id: orderId,
      provider: "r2",
      bucket: "r2-order-files",
      object_key: `orders/${orderId}/files/design.tiff`,
      original_filename: "design.tiff",
      content_type: "image/tiff",
      category: "design",
    };
    const pdf = { ...tiff, original_filename: "design.pdf", object_key: `orders/${orderId}/files/design.pdf`, content_type: "application/pdf" };

    expect(isDesignerPreviewableRaster(tiff)).toBe(true);
    expect(isDesignerBrowserPdf(pdf)).toBe(true);
    expect(isDesignerPreviewableRaster({ ...tiff, content_type: "image/svg+xml" })).toBe(false);
    expect(isDesignerPreviewableRaster({ ...tiff, category: "payment" })).toBe(false);
  });

  it("builds a stable, source-specific sidecar path", () => {
    const source = {
      orderId,
      provider: "supabase",
      bucket: "order-docs",
      objectKey: `orders/${orderId}/files/design.png`,
    };
    const previewPath = getDesignerPreviewObjectPath(source);

    expect(previewPath).toMatch(new RegExp(`^orders/${orderId}/preview-cache/[a-f0-9]{64}\\.webp$`));
    expect(getDesignerPreviewObjectPath(source)).toBe(previewPath);
    expect(getDesignerPreviewObjectPath({ ...source, provider: "r2" })).not.toBe(previewPath);
    expect(isDesignerPreviewObjectPath({ orderId, objectKey: previewPath })).toBe(true);
    expect(getDesignerPreviewObjectPath({ ...source, orderId: "../other-order" })).toBeNull();
  });

  it.each([
    `orders/${orderId}/files/../../33333333-3333-4333-8333-333333333333/design.png`,
    `orders/${orderId}/files/%2e%2e/%2e%2e/33333333-3333-4333-8333-333333333333/design.png`,
    `orders/${orderId}/files/%252e%252e/%252e%252e/33333333-3333-4333-8333-333333333333/design.png`,
    `orders/${orderId}/files/..\\..\\33333333-3333-4333-8333-333333333333\\design.png`,
    `orders/${orderId}/files/..%5c..%5c33333333-3333-4333-8333-333333333333%5cdesign.png`,
  ])("rejects a non-canonical asset key: %s", (objectKey) => {
    const fileRecord = {
      order_id: orderId,
      provider: "r2",
      bucket: "r2-order-files",
      object_key: objectKey,
      original_filename: "design.png",
      content_type: "image/png",
      category: "design",
    };

    expect(isCanonicalOrderAssetObjectKey({ orderId, objectKey })).toBe(false);
    expect(isDesignerPreviewableRaster(fileRecord)).toBe(false);
    expect(isDesignerBrowserPdf({ ...fileRecord, content_type: "application/pdf" })).toBe(false);
    expect(getDesignerPreviewObjectPath({
      orderId,
      provider: "r2",
      bucket: "r2-order-files",
      objectKey,
    })).toBeNull();
  });

  it("streams a source image into a small oriented WebP preview", async () => {
    const source = await sharp({
      create: {
        width: 120,
        height: 60,
        channels: 3,
        background: "#1d4ed8",
      },
    }).png().toBuffer();
    const response = new Response(source, {
      headers: { "content-length": String(source.length) },
    });

    const preview = await createDesignerPreviewBuffer(response);
    const metadata = await sharp(preview).metadata();

    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBe(120);
    expect(metadata.height).toBe(60);
    expect(preview.length).toBeLessThan(source.length);
  });

  it("rejects malformed or oversized source data", async () => {
    const malformed = new Response("not an image");
    await expect(createDesignerPreviewBuffer(malformed)).rejects.toThrow();

    const oversized = new Response(new Uint8Array([1]), {
      headers: { "content-length": String(200 * 1024 * 1024 + 1) },
    });
    await expect(createDesignerPreviewBuffer(oversized)).rejects.toMatchObject({
      code: "PREVIEW_SOURCE_TOO_LARGE",
    });
  });
});
