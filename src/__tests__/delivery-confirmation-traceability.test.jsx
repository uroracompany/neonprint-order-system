import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path) => readFileSync(resolve(path), "utf8");
const deliveryPage = read("src/pages/page-delivery.jsx");
const sharedDetail = read("src/components/orders/OrderDetailModal.jsx");
const dashboard = read("src/pages/dashboard.jsx");

describe("delivery confirmation UI contracts", () => {
  it("routes every delivery through the required executor form and new RPC signature", () => {
    expect(deliveryPage).toContain('id="delivery-confirmation-title">Registrar entrega');
    expect(deliveryPage).toContain("Yo, responsable asignado");
    expect(deliveryPage).toContain("Otra persona");
    expect(deliveryPage).toContain('id="delivery-other-executor"');
    expect(deliveryPage).toContain("p_executor_type: executorType");
    expect(deliveryPage).toContain("p_other_executor_name:");
    expect(deliveryPage).toContain("p_delivery_comment:");
    expect(deliveryPage).toContain("Indica el nombre de la otra persona");
    expect(deliveryPage).toContain("otherExecutorInputRef.current?.focus()");
    expect(deliveryPage).toContain("ref={otherExecutorInputRef}");
    expect(deliveryPage).not.toContain('from("order_events").insert');
  });

  it("opens the form from the card without marking an order delivered", () => {
    const quickHandler = deliveryPage.slice(
      deliveryPage.indexOf("const handleOpenDeliveryForm"),
      deliveryPage.indexOf("const handleArchiveOrder"),
    );
    expect(quickHandler).toContain("setSelectedOrder(order || null)");
    // The card opens the drawer with the registration dialog already open; nothing is marked delivered until Confirmar entrega.
    expect(quickHandler).toContain("setRegisterRequestOrderId(order?.id || null)");
    expect(quickHandler).not.toContain('rpc("delivery_mark_order_delivered"');
    expect(deliveryPage).toContain('title={deliverBlocked ? PAYMENT_DELIVERY_BLOCKED_MESSAGE : waitingForTermination ? TERMINATION_DELIVERY_WAIT_MESSAGE : "Registrar entrega"}');
  });

  it("uses the private relation for Delivery and displays structured or legacy data", () => {
    expect(deliveryPage).toContain("DELIVERY_ORDER_SELECT");
    expect(deliveryPage).toContain("getDeliveryConfirmation(order)");
    expect(deliveryPage).toContain("Comentario de entrega (registro histórico)");
    expect(deliveryPage).toContain("setExecutorType(executorTypeSaved || \"assigned_delivery\")");
  });

  it("exposes confirmation details only through the explicit admin capability", () => {
    expect(sharedDetail).toContain("showDeliveryConfirmation = false");
    expect(sharedDetail).toContain('from("delivery_confirmations")');
    expect(sharedDetail).toContain("Confirmación de entrega");
    expect(sharedDetail).toContain("deliveryConfirmationLoading");
    expect(sharedDetail).toContain("deliveryConfirmationError");
    expect(sharedDetail).toContain("Cargando confirmación de entrega");
    expect(sharedDetail).toContain("Reintentar");
    expect(dashboard).toContain("showDeliveryConfirmation");
  });

  it("keeps the registration form out of the detail and inside its own dialog", () => {
    const source = deliveryPage.replace(/\r\n/g, "\n");
    const dialogStart = source.indexOf('className="pd-rework-modal pd-register-modal"');
    const dialogEnd = source.indexOf('className="pd-rework-modal" ref={reworkDialogRef}');
    const dialog = source.slice(dialogStart, dialogEnd);

    expect(dialogStart).toBeGreaterThan(0);
    expect(dialog).toContain('role="dialog"');
    expect(dialog).toContain('aria-modal="true"');
    ["Yo, responsable asignado", "Otra persona", 'id="delivery-comment"', "Confirmar entrega", "Cancelar"].forEach((text) => {
      expect(dialog).toContain(text);
    });
    expect(dialog).toContain("handleUpdateStatus(ORDER_STATUS.IN_DELIVERED)");
    // Outside the dialog, the form fields exist exactly once (no copy left in the detail) and the footer only opens the dialog.
    expect(source.split('id="delivery-comment"')).toHaveLength(2);
    expect(source.split("Yo, responsable asignado")).toHaveLength(2);
    expect(source).toContain("registerTriggerRef.current = event.currentTarget; setRegisterOpen(true);");
    expect(source).toContain('aria-haspopup="dialog"');
    expect(source).toContain("if (event.key === \"Escape\" && !registerBusyRef.current)");
  });

  it("uses the shared voucher card and keeps the detail summary above it", () => {
    const source = deliveryPage.replace(/\r\n/g, "\n");
    expect(source).toContain('import OrderVoucherPreview from "../components/orders/OrderVoucherPreview"');
    expect(source).toContain('<OrderVoucherPreview order={order} className="pd-delivery-voucher" />');
    expect(source).not.toContain("SecureImageLink");
    const summary = source.indexOf('aria-label="Resumen de la orden"');
    const voucher = source.indexOf("<OrderVoucherPreview");
    const support = source.indexOf('className="pd-delivery-detail-support-grid"');
    expect(summary).toBeGreaterThan(0);
    expect(summary).toBeLessThan(voucher);
    expect(voucher).toBeLessThan(support);
  });

  it("starts the registration dialog from a clean form every time it opens", () => {
    const source = deliveryPage.replace(/\r\n/g, "\n");
    const effect = source.slice(source.indexOf("const [executorTypeSaved, executorNameSaved, deliveryCommentSaved] = JSON.parse(savedConfirmationKey)"));
    const body = effect.slice(0, effect.indexOf("\n  }, [orderId, savedConfirmationKey"));
    expect(body).toContain('setExecutorType(executorTypeSaved || "assigned_delivery")');
    expect(body).toContain('setDeliveryFormError("")');
    expect(body).toContain('if (registerOpen) setActionError("")');
    // F3-05: keyed on the saved confirmation's content, so a fresh copy of the order never resets a form being filled.
    expect(effect).toContain("}, [orderId, savedConfirmationKey, registerOpen]);");
    expect(source).toMatch(/preserveOpenOrderState: false,\s*preserveMissingOpenOrders: true,/);
  });
});
