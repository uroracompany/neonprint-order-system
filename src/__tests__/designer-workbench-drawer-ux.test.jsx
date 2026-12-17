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

describe("Designer workbench drawer UX", () => {
  it("opens the card Files action at design files while Ver orden keeps the default open", () => {
    const orderCardStart = designerSource.indexOf('orderType={isUrgent ? "911" : "normal"}');
    const cardActions = designerSource.slice(
      orderCardStart,
      designerSource.indexOf("canDesignerSendInternalOrderToQuote(order", orderCardStart),
    );

    // The shared "Ver orden" button calls onView; the Designer passes its default open (stage 1A).
    expect(cardActions).toContain("onView={() => handleViewOrder(order)}");
    expect(cardActions).toMatch(/className="card-action-btn files-icon"[\s\S]*?handleViewOrder\(order,\s*\{\s*focusDesignFiles:\s*true\s*\}\)[\s\S]*?aria-label="Archivos"/);
    expect(designerSource).toContain("focusDesignFilesOnOpen={pendingFilesNavigationOrderId === selectedOrder.id}");
    expect(designerSource).toContain("onDesignFilesNavigationConsumed={setPendingFilesNavigationOrderId}");
  });

  it("opens the Files tab from the header upload action", () => {
    expect(detailSource).toContain('useState("information")');
    expect(detailSource).toContain("const handleShowFiles = useCallback(() => setActiveTab(\"files\"), [])");
    expect(detailSource).toContain("onClick={handleShowFiles}");
    expect(detailSource).toContain("<WorkbenchDetailTabs");
    expect(detailSource.indexOf("Subir archivos")).toBeLessThan(detailSource.indexOf("Link de seguimiento"));
  });

  it("keeps send actions in the Modal footer while saving files automatically", () => {
    expect(detailSource).toMatch(/footer=\{\s*\([\s\S]*?className="designer-order-modal__footer"[\s\S]*?Enviar a caja[\s\S]*?\)\s*\}/);
    expect(detailSource).not.toMatch(/designer-order-modal__body[\s\S]*?className="designer-order-modal__footer"/);
    expect(detailSource).toContain('returnHandoff ? "Regresar a Caja" : "Enviar a caja"');
    expect(detailSource).toContain("disabled={!canSendToQuotation || quotationSending}");
    expect(detailSource).toContain("filesBusy");
    expect(detailSource).not.toContain("Guardar archivos");
  });

  it("removes visible footer help while retaining the accessible disabled-state explanation", () => {
    expect(detailSource).not.toContain("footerNote");
    expect(detailSource).toContain('id="designer-send-to-cashier-requirements" className="sr-only"');
    expect(detailSource).toContain('aria-describedby={canSendToQuotation ? undefined : "designer-send-to-cashier-requirements"}');
    expect(detailSource).toContain("title={canSendToQuotation ? undefined : sendToQuotationBlockReason}");
  });

  it("styles only the voucher upload icon larger and blue", () => {
    // The voucher no longer uses an upload zone: it is a preview card with replace/add actions.
    expect(detailSource).toContain("designer-order-detail-voucher__preview");
    expect(detailSource).not.toContain("file-upload-zone--designer-voucher");
    expect(designerStyles).toMatch(/designer-order-modal__card-title--voucher\s*>\s*svg\s*\{[^}]*color:\s*#2563eb;/s);
  });
});
