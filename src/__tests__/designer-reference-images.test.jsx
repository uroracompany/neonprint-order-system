import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

const testDirectory = dirname(fileURLToPath(import.meta.url));
const designerSource = readFileSync(resolve(testDirectory, "../pages/page-designer.jsx"), "utf8");
const designerStyles = readFileSync(resolve(testDirectory, "../css-components/page-designer.css"), "utf8");
const detailSource = designerSource.slice(
  designerSource.indexOf("export function OrderDetailModal"),
  designerSource.indexOf("export default function PageDesigner"),
);

describe("Designer order detail reference images", () => {
  it("does not render or manage optional reference images from the detail drawer", () => {
    expect(detailSource).not.toMatch(/referenceStates|referenceSaving|pendingReferenceFiles|referenceAssets/);
    expect(detailSource).not.toContain("designer_manage_reference_images");
    expect(detailSource).not.toContain("Agregar imágenes de referencia");
  });

  it("does not delete persisted reference records when removing their detail UI", () => {
    expect(detailSource).not.toContain("designer_manage_reference_images");
    expect(detailSource).not.toMatch(/delete\(['"]reference_images['"]\)|update\(\{[^}]*reference_images/s);
  });

  it("preserves the existing send action while removing manual file save", () => {
    expect(detailSource).toContain('returnHandoff ? "Regresar a Caja" : "Enviar a caja"');
    expect(detailSource).not.toContain("Guardar archivos");
  });

  it("keeps the existing voucher preview and upload labels", () => {
    expect(detailSource.indexOf("Voucher de la orden")).toBeGreaterThanOrEqual(0);

    expect(detailSource).toContain('buttonLabel="Subir voucher"');
    expect(detailSource).toContain('alt="Voucher de la orden"');
    expect(detailSource).toContain("Revisar voucher de la orden");
  });

  it("opens the files tab from the header", () => {
    expect(detailSource).toContain("Subir archivos");
    expect(detailSource.indexOf("Subir archivos")).toBeLessThan(detailSource.indexOf("Link de seguimiento"));
    expect(detailSource).toContain("onClick={handleShowFiles}");

    expect(designerStyles).toMatch(/designer-order-modal__card-title--voucher\s*>\s*svg\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px;[^}]*color:\s*#2563eb;/s);
    expect(designerStyles).toMatch(/designer-order-modal__card-title--design-files\s*>\s*svg\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px;/s);
  });
});
