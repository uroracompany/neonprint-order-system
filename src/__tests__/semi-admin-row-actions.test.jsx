import { describe, expect, it } from "vitest";
import { areOrderTimestampsEquivalent } from "../utils/orderTimestamp";
import { readProjectFile } from "../test-utils/read-project-file.js";

const page = readProjectFile("src/pages/pages-seller.jsx");

describe("Semi-Admin actions in order assignment records", () => {
  it("renders catalog-approved assignment and production controls in the list", () => {
    // How each action looks in cards and rows is tested in seller-order-view.test.js.
    expect(page).toContain("getOperationalActions={getSemiAdminRowActions}");
    expect(page).toContain("void handleOpenSemiAdminRowAction(action.operational, order);");
    expect(page).toContain("!areOrderTimestampsEquivalent(catalog.order_updated_at, order.updated_at)");
    expect(page).toContain('if (action.key === "send_to_designer")');
    expect(page).toContain('if (action.key === "send_to_quote")');
    expect(page).toContain('if (action.key === "send_design_to_quote")');
    expect(page).toContain('if (action.key === "route_production")');
    expect(page).toContain("setSendingToDesigner(order)");
    expect(page).toContain("setSendingToQuotation(order)");
    const sendDesignToQuoteRowAction = page.match(/if \(action\.key === "send_design_to_quote"\) \{([\s\S]*?)\n {4}\}/);
    expect(sendDesignToQuoteRowAction?.[1]).toContain("setSemiAdminQuoteAssignment(order)");
    expect(sendDesignToQuoteRowAction?.[1]).not.toContain("handleViewOrder(order)");
    expect(page).toContain("onOpenQuoteAssignment={() => setSemiAdminQuoteAssignment(selectedOrder)}");
    expect(page).toContain('action.key === "return_quote_to_previous_stage"');
    expect(page).toContain('handleSemiAdminOperation("send_design_to_quote", { quote_id: quoteId }, semiAdminQuoteAssignment)');
    expect(page).toContain('open={!!semiAdminQuoteAssignment}');
    expect(page).toContain('order={semiAdminQuoteAssignment}');
    expect(page).toContain('title="Enviar a Caja"');
    expect(page).toContain('onConfirm={handleConfirmSemiAdminQuoteAssignment}');
    expect(page).toContain('setSemiAdminQuoteReturn({ order, actionKey: action.key, targetOverride: "sales" })');
    expect(page.replace(/\s+/g, " ")).toContain('actionKey: action.key, targetOverride: action.target_stage === "sales" ? "sales" : "designer"');
    expect(page).toContain('const actionKey = returnContext?.actionKey || "return_quote_to_design";');
    expect(page).toContain('handleSemiAdminOperation(actionKey, { reason }, returnOrder)');
    expect(page).toContain('targetOverride={semiAdminQuoteReturn?.targetOverride || "designer"}');
    expect(page).toContain('minReasonLength={10}');
  });

  it("keeps catalog actions visible when timestamp formats represent the same exact instant", () => {
    expect(areOrderTimestampsEquivalent("2026-09-28T10:15:30.123Z", "2026-09-28T10:15:30.123000+00:00")).toBe(true);
    expect(areOrderTimestampsEquivalent("2026-09-28 10:15:30.123456+00", "2026-09-28T10:15:30.1234560Z")).toBe(true);
    expect(areOrderTimestampsEquivalent("2026-09-28T12:15:30.5+02:00", "2026-09-28 10:15:30.500Z")).toBe(true);
  });

  it("fails closed for missing, invalid, or genuinely stale catalog timestamps", () => {
    expect(areOrderTimestampsEquivalent(undefined, "2026-09-28T10:15:30Z")).toBe(false);
    expect(areOrderTimestampsEquivalent("not-a-timestamp", "2026-09-28T10:15:30Z")).toBe(false);
    expect(areOrderTimestampsEquivalent("2026-09-28T10:15:30.123456Z", "2026-09-28T10:15:30.123457Z")).toBe(false);
    expect(page).toContain("const catalog = semiAdminOperationalCatalogs[order.id];");
    expect(page).toContain("if (!catalog || !areOrderTimestampsEquivalent(catalog.order_updated_at, order.updated_at)) return [];");
  });

  it("keeps payment Caja-only and opens the shared production assignment from detail and row actions", () => {
    expect(page).toContain("onOpenProductionAssignment={handleOpenSemiAdminProductionAssignment}");
    expect(page).not.toContain("onOpenPayment={() => setSemiAdminPaymentOrder(selectedOrder)}");
    expect(page).toContain('handleSemiAdminOperation("route_production", { area_assignments: assignments }, targetOrder)');
    expect(page).toContain("setSemiAdminProductionOrder(detail.order)");
    expect(page).toContain('semiAdminOperationLoading');
    expect(page).toContain("semiAdminQuoteResponsibilityReassignment");
    expect(page).toContain("semiAdminDesignReassignment");
  });
});
