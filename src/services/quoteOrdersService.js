// The steps Caja takes with an order. Each one is a database function that checks the permissions, the stage and the
// version of the order again; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";
import { PAYMENT_STATUS } from "../utils/constants";
import { checkPayment } from "../utils/quoteOrderRules";

const withVersion = (order, params) => ({ p_order_id: order.id, ...params, p_expected_updated_at: order.updated_at });

const assignInvoiceCode = (order, invoice) => supabase.rpc("quote_assign_invoice_code", withVersion(order, { p_invoice_number: invoice }));

/**
 * Saves what was written in the payment of an order. `draft`: { status, invoice }, already accepted by checkPayment.
 * Besides { data, error }, `order` is the version that was left if only the invoice code could be saved.
 */
export async function savePayment(order, draft) {
  const { mode, status, invoice, isInvoiceOnly } = checkPayment(order, draft);
  if (isInvoiceOnly) return assignInvoiceCode(order, invoice);
  if (mode === "complete") {
    return supabase.rpc("quote_resolve_production_partial_payment_cashier", withVersion(order, { p_target_status: status }));
  }
  if (mode === "correct") {
    return supabase.rpc("quote_set_order_payment", withVersion(order, { p_payment_status: status, p_invoice_payment: null }));
  }
  // "Pagado" saves the code and the payment together; the others need the code to be saved first.
  let current = order;
  if (status !== PAYMENT_STATUS.PAID && invoice !== String(order.invoice_number || "").trim()) {
    const assigned = await assignInvoiceCode(order, invoice);
    if (assigned.error || !assigned.data) return assigned;
    current = { ...order, ...assigned.data };
  }
  const answer = await supabase.rpc("quote_save_cashier_payment", withVersion(current, { p_invoice_number: invoice, p_payment_status: status }));
  return current === order ? answer : { ...answer, order: current };
}

export const authorizeProduction = (order) => supabase.rpc("authorize_order_for_production", withVersion(order, {}));

export const returnOrderFromQuote = (order, reason) => supabase.rpc("return_quote_order_for_correction", {
  p_order_id: order.id,
  p_reason: reason,
});

// Caja has seen what the order came back with. `handoff`: the return that was answered.
export const acknowledgeReturn = (handoff) => supabase.rpc("acknowledge_order_return", { p_handoff_id: handoff.id });

export const linkOrderClient = (order, client) => supabase.rpc("quote_link_order_client", {
  p_order_id: order.id,
  p_client_id: client.id,
});

// Which of these orders were paid between two moments.
export const listPaidOrders = (orderIds, from, to) => supabase
  .from("order_events")
  .select("order_id")
  .in("order_id", orderIds)
  .in("event_type", ["payment_confirmed", "semi_admin_payment_updated", "payment_corrected", "credit_resolved"])
  .neq("old_payment_status", PAYMENT_STATUS.PAID)
  .eq("new_payment_status", PAYMENT_STATUS.PAID)
  .gte("created_at", from.toISOString())
  .lt("created_at", to.toISOString());
