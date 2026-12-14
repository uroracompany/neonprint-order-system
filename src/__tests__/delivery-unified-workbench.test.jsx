import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/pages/page-delivery.jsx", "utf8");
const styles = readFileSync("src/css-components/page-delivery.css", "utf8");

describe("Delivery unified Designer-style workbench", () => {
  it("uses one main workbench and removes the sidebar, profile, notifications page, and recent subset", () => {
    expect(page).not.toContain('import Sidebar from "../components/Sidebar"');
    expect(page).not.toContain("DeliveryProfileModule");
    expect(page).not.toContain("DesignerNotificationsModule");
    expect(page).not.toContain('activeTab === "notifications"');
    expect(page).not.toContain('activeTab === "profile"');
    expect(page).not.toContain("Listas para entregar");
    expect(page).toContain("Bandeja de trabajo");
    expect(page).toContain("NotificationCenter");
    expect(page).not.toContain('onViewAll={() => setActiveTab("notifications")}');
  });

  it("keeps filters, pagination, payment gating, archive and delivery transitions", () => {
    expect(page).toContain("filterStatus");
    expect(page).toContain("filterClient");
    expect(page).toContain("filterArchive");
    expect(page).toContain("filterOverdue");
    expect(page).toContain("<Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} />");
    expect(page).toContain("isPaymentDeliveryEligible(order?.payment_status)");
    expect(page).toContain('rpc("delivery_mark_order_delivered"');
    expect(page).toContain('rpc("delivery_return_completed_files_to_production"');
    expect(page).toContain("canArchiveOrder(order, ARCHIVE_MODULES.DELIVERY, user?.id)");
  });

  it("presents order details as a responsive right-side drawer", () => {
    expect(page).toContain("dlv-order-drawer-overlay");
    expect(page).toContain("dlv-order-drawer");
    expect(styles).toContain(".dlv-order-drawer-overlay");
    expect(styles).toContain("justify-content: flex-end;");
    expect(styles).toContain("@media (max-width: 760px)");
    expect(styles).toContain(".dlv-order-drawer");
  });

  it("closes the drawer with an exit animation and restores focus accessibly", () => {
    expect(page).toContain('className={`pd-modal-overlay dlv-order-drawer-overlay${isClosing ? " is-closing" : ""}`}');
    expect(page).toContain('className={`pd-modal dlv-order-drawer${isClosing ? " is-closing" : ""}`}');
    expect(page).toContain('document.addEventListener("keydown", handleDrawerKeyDown)');
    expect(page).toContain("closeButtonRef.current?.focus()");
    expect(page).toContain("if (trigger?.isConnected) trigger.focus()");
    const focusEffectStart = page.indexOf("useEffect(() => {\n    if (!orderId) return undefined;");
    const focusEffectEnd = page.indexOf("\n\n  useEffect", focusEffectStart + 1);
    const focusEffect = page.slice(focusEffectStart, focusEffectEnd);
    expect(focusEffect.indexOf("const trigger = triggerElementRef?.current;")).toBeLessThan(focusEffect.indexOf("return () => {"));
    expect(focusEffect.slice(focusEffect.indexOf("return () => {")).trimStart()).not.toContain("const trigger = triggerElementRef?.current;");
    expect(styles).toContain(".dlv-order-drawer.is-closing");
    expect(styles).toContain(".dlv-order-drawer-overlay.is-closing");
    expect(styles).toContain("@keyframes dlv-drawer-out");
  });

  it("makes the order card keyboard activatable without intercepting child controls", () => {
    expect(page).toContain('role="group"');
    expect(page).toContain("tabIndex={0}");
    expect(page).toContain('aria-keyshortcuts="Enter Space"');
    expect(page).toContain("event.target !== event.currentTarget");
    expect(page).toContain('if (event.key !== "Enter" && event.key !== " ") return;');
    expect(page).toContain("event.preventDefault()");
    expect(page).toContain("aria-label={`Abrir detalle de la orden");
    expect(styles).toContain(".dlv-root .pd-order-card:focus-visible");
  });

  it("returns focus to the register-delivery trigger when that action opens the drawer", () => {
    const handlerStart = page.indexOf("const handleOpenDeliveryForm");
    const handlerEnd = page.indexOf("const handleArchiveOrder", handlerStart);
    const deliveryHandler = page.slice(handlerStart, handlerEnd);

    expect(deliveryHandler).toContain("prepareOrderDrawerOpen(event.currentTarget)");
    expect(deliveryHandler).toContain("setSelectedOrder(order || null)");
    expect(page).toContain("const prepareOrderDrawerOpen = (triggerElement) =>");
  });

  it("traps keyboard focus inside the main drawer while leaving the rework dialog in control", () => {
    expect(page).toContain("const drawerRef = useRef(null)");
    expect(page).toContain('event.key !== "Tab"');
    expect(page).toContain("drawer.querySelectorAll(");
    expect(page).toContain("const focusEscaped = !drawer.contains(document.activeElement)");
    expect(page).toContain("(event.shiftKey ? last : first).focus()");
    expect(page).toContain("drawer.focus()");
    // The drawer trap pauses while either dialog (registration or rework) is in control.
    expect(page).toContain("if (!orderId || reworkOpen || registerOpen) return undefined;");
  });
});
