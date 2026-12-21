import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("Caja payment management integration", () => {
  it("keeps the detail mounted while opening the payment modal in a nested layer", () => {
    const source = read("src/pages/page-quote.jsx");

    expect(source).toContain("const [paymentModalOrder, setPaymentModalOrder] = useState(null)");
    expect(source).toContain("nested={Boolean(selectedOrder && paymentModalOrder?.id === selectedOrder.id)}");
    expect(source).toContain("onOpenPayment={handleOpenPayment}");
    expect(source).toContain("canResolveProductionPartialPaymentEligible={Boolean(selectedOrder && canResolveProductionPartialPayment(selectedOrder, user?.id, profile))}");
    expect(source).toContain("onConfirm={handleConfirmPaymentFromModal}");
    expect(source).toContain("setPaymentModalOrder(null)");
  });

  it("guards table and card payment actions after production authorization except for partial resolution", () => {
    const source = read("src/pages/page-quote.jsx");
    const occurrences = source.match(/title="Gestionar pago"/g) || [];
    const guard = "((!order.production_authorized_at && !order.production_authorized_by) || canResolveProductionPartialPayment(order, user?.id, profile))";
    const tableRowStart = source.indexOf('className="row-hover ps-order-row"');
    const tableRow = source.slice(tableRowStart, source.indexOf("</tr>", tableRowStart));
    // ADR 0008 stage 4: the Caja card actions are the shared WorkbenchCardActions with the Caja buttons as children.
    const cardStart = source.indexOf('<WorkbenchCardActions section="pq" onView={() => handleViewOrder(order)}>');
    expect(cardStart).toBeGreaterThan(-1);
    const card = source.slice(cardStart, source.indexOf("</WorkbenchCardActions>", cardStart));

    expect(occurrences).toHaveLength(2); // table row and card; detail uses its own labeled control
    expect(tableRow).toContain(guard);
    expect(tableRow).toContain('title="Gestionar pago"');
    expect(tableRow).toContain("handleOpenPayment(order)");
    expect(card).toContain(guard);
    expect(card).toContain('title="Gestionar pago"');
    expect(card).toContain("handleOpenPayment(order)");
    expect(card).toContain('aria-label="Autorizar para Producción"');

    // Hiding the row control must not remove access to payment management from order details.
    expect(source).toContain("onOpenPayment={handleOpenPayment}");
    expect(source).toContain("onConfirm={handleConfirmPaymentFromModal}");
  });

  it("offers an assigned Cashier a narrow action for authorized post-production partial orders", () => {
    const source = read("src/pages/page-quote.jsx");
    const modal = read("src/components/ui/PaymentFormModal.jsx");

    expect(source).toContain("const canResolveProductionPartialPayment = (order, userId, actorProfile) => (");
    expect(source).toContain("isPaymentPartial(order?.payment_status)");
    expect(source).toContain("production_authorized_at && order?.production_authorized_by");
    expect(source).toContain('supabase.rpc("quote_resolve_production_partial_payment_cashier"');
    expect(source).toContain("p_target_status: paymentStatus");
    expect(source).toContain("p_expected_updated_at: order.updated_at");
    expect(source).toContain("productionPartialResolutionMode={Boolean(paymentModalOrder");
    expect(modal).toContain("Selecciona el estado");
    expect(modal).toContain("{ value: PAYMENT_STATUS.PAID, label: \"Pagado\" }");
    expect(modal).toContain("{ value: PAYMENT_STATUS.CREDIT, label: \"Pago a crédito\"");
    expect(modal).toContain("...(productionPartialResolutionMode ? { isProductionPartialResolution: true } : {})");
    expect(modal).not.toContain("productionPartialResolutionMode ? [\n        { value: PAYMENT_STATUS.PENDING");
  });

  it("opens the paginated table row by Enter or Space only when the row itself is the key target", () => {
    const source = read("src/pages/page-quote.jsx");
    const rowStart = source.indexOf('className="row-hover ps-order-row"');
    const row = source.slice(rowStart, source.indexOf("</tr>", rowStart));

    expect(source.slice(0, rowStart)).toContain("paginatedOrders.map(order => (");
    expect(row).toMatch(/onKeyDown=\{\(event\) => \{\s*if \(event\.target !== event\.currentTarget\) return;\s*if \(event\.key === "Enter" \|\| event\.key === " "\)/);
    expect(row).toContain("event.preventDefault()");
    expect(row).toContain("handleViewOrder(order)");
    expect(row).toContain("event.stopPropagation(); handleOpenPayment(order)");

    const cardStart = source.indexOf('<WorkbenchCardActions section="pq" onView={() => handleViewOrder(order)}>');
    const card = source.slice(cardStart, source.indexOf("</WorkbenchCardActions>", cardStart));
    expect(cardStart).toBeGreaterThan(-1);
    expect(card).toContain("event.stopPropagation(); handleOpenPayment(order)");
  });
});
