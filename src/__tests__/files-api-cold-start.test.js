import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("files API cold start (F1-05)", () => {
  it("loads sharp only when an image is processed", () => {
    for (const path of ["server/storage-gateway.js", "server/order-asset-preview.js"]) {
      const source = read(path);
      expect(source, path).not.toMatch(/^import sharp from "sharp";/m);
      expect(source, path).toContain('import { loadSharp } from "./lazy-sharp.js";');
      expect(source, path).toContain("const sharp = await loadSharp();");
    }
    expect(read("server/lazy-sharp.js")).toContain('import("sharp")');
  });
});
