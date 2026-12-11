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
    const orderCardStart = designerSource.indexOf('data-order-type={isUrgent ? "911" : "normal"}');
    const cardActions = designerSource.slice(
      orderCardStart,
      designerSource.indexOf("canDesignerSendInternalOrderToQuote(order", orderCardStart),
    );

    expect(cardActions).toMatch(/className="card-action-btn view-text"[\s\S]*?handleViewOrder\(order\)[\s\S]*?aria-label="Ver orden"/);
    expect(cardActions).toMatch(/className="card-action-btn files-icon"[\s\S]*?handleViewOrder\(order,\s*\{\s*focusDesignFiles:\s*true\s*\}\)[\s\S]*?aria-label="Archivos"/);
    expect(designerSource).toContain("focusDesignFilesOnOpen={pendingFilesNavigationOrderId === selectedOrder.id}");
    expect(designerSource).toContain("onDesignFilesNavigationConsumed={setPendingFilesNavigationOrderId}");
  });

  it("scrolls and focuses the design-files section from the header upload action", () => {
    expect(detailSource).toContain("handleScrollToDesignFiles");
    expect(detailSource).toContain("designFilesRef.current?.scrollIntoView");
    expect(detailSource).toContain("designFilesRef.current?.focus({ preventScroll: true })");
    expect(detailSource).toContain('window.matchMedia?.("(prefers-reduced-motion: reduce)")');
    expect(detailSource.indexOf("Subir archivos")).toBeLessThan(detailSource.indexOf("Link de seguimiento"));
    expect(detailSource).toContain('ref={designFilesRef}');
  });

  it("renders send/save actions in the Modal footer, outside the scrollable body", () => {
    expect(detailSource).toMatch(/footer=\{\s*\(\s*<div className="designer-order-modal__footer">[\s\S]*?Enviar a caja[\s\S]*?Guardar archivos[\s\S]*?\)\s*\}/);
    expect(detailSource).not.toMatch(/designer-order-modal__body[\s\S]*?className="designer-order-modal__footer"/);
    expect(detailSource).toContain('returnHandoff ? "Regresar a Caja" : "Enviar a caja"');
    expect(detailSource).toContain("disabled={!canSaveChanges}");
  });

  it("removes visible footer help while retaining the accessible disabled-state explanation", () => {
    expect(detailSource).not.toContain("footerNote");
    expect(detailSource).toContain('id="designer-send-to-cashier-requirements" className="sr-only"');
    expect(detailSource).toContain('aria-describedby={canSendToQuotation ? undefined : "designer-send-to-cashier-requirements"}');
    expect(detailSource).toContain("title={canSendToQuotation ? undefined : sendToQuotationBlockReason}");
  });

  it("styles only the voucher upload icon larger and blue", () => {
    expect(detailSource).toContain('className="file-upload-zone--designer-voucher"');
    expect(designerStyles).toMatch(/\.designer-order-detail-drawer \.file-upload-zone--designer-voucher \.file-upload-zone__icon\s*\{[^}]*color:\s*#1d4ed8;/s);
    expect(designerStyles).toMatch(/\.designer-order-detail-drawer \.file-upload-zone--designer-voucher \.file-upload-zone__icon svg\s*\{[^}]*width:\s*32px;[^}]*height:\s*32px;[^}]*color:\s*#1d4ed8;/s);
    expect(designerStyles).toMatch(/\.designer-order-detail-drawer \.file-upload-zone--designer-voucher\s*\{[^}]*min-height:\s*190px;/s);
  });
});
