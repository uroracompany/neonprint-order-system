import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildPaymentReceiptPath } from "../utils/uploadOrderAsset";

const orderId = "c2eb9744-c24b-4772-a865-1e2c82b116e6";
const gateway = readFileSync(resolve("server/storage-gateway.js"), "utf8");
const quotePage = readFileSync(resolve("src/pages/page-quote.jsx"), "utf8");
const dashboard = readFileSync(resolve("src/pages/dashboard.jsx"), "utf8");
const advancedSettings = readFileSync(resolve("src/components/orders/AdminAdvancedSettings.jsx"), "utf8");

describe("payment receipt upload path", () => {
  it("builds the order-scoped key required by the secure upload gateway", () => {
    vi.spyOn(Date, "now").mockReturnValue(1788060343974);

    expect(buildPaymentReceiptPath(orderId, "comprobante.png"))
      .toBe(`orders/${orderId}/payment-1788060343974-comprobante.png`);

    vi.restoreAllMocks();
  });

  it("normalizes payment filenames into an unambiguous canonical object key", () => {
    vi.spyOn(Date, "now").mockReturnValue(1788060343974);

    expect(buildPaymentReceiptPath(orderId, "Recibo ñandú ? # 50%.PNG"))
      .toBe(`orders/${orderId}/payment-1788060343974-recibo-nandu---50.png`);
    expect(buildPaymentReceiptPath(orderId, "../../comprobante final.jpg"))
      .toBe(`orders/${orderId}/payment-1788060343974-....comprobante-final.jpg`);
    expect(gateway).toContain("isCanonicalPaymentPath");
    expect(gateway).toContain("La ruta del comprobante de pago no es canónica.");
    expect(gateway).toContain("const encodeAssetReferenceKey");

    vi.restoreAllMocks();
  });

  it("keeps payment uploads on Caja's shared path helper and removes Admin payment upload routes", () => {
    expect(gateway).toContain("isCanonicalOrderAssetObjectKey");
    expect(quotePage).toContain("buildPaymentReceiptPath(order.id, receiptFile.name)");
    expect(dashboard).not.toContain("buildPaymentReceiptPath(currentOrder.id, receiptFile.name)");
    expect(dashboard).not.toContain('action: "register_payment"');
    expect(advancedSettings).not.toContain("buildPaymentReceiptPath(order.id, receiptFile.name)");
    expect(advancedSettings).not.toContain("onPayment");
  });
});
