// The steps of handing an order over and of what comes back from Producción. Each one is a database function that checks the
// permissions, the stage and the version of the order again; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";

const withVersion = (order, params = {}) => ({ p_order_id: order.id, ...params, p_expected_updated_at: order.updated_at });

/** `draft`: what DeliverOrderWindow answers, { receiver, comment, executor }; empty is the client, nothing and oneself. */
export const deliverOrder = (order, { receiver, comment, executor }) => supabase.rpc("deliver_order", withVersion(order, {
  p_receiver_name: receiver || null,
  p_comment: comment || null,
  p_other_executor_name: executor || null,
}));

export const undoDelivery = (order) => supabase.rpc("delivery_revert_order_to_completed", withVersion(order));

// The same reason for every file that has to be made again.
export const returnToProduction = (order, fileIds, reason) => supabase.rpc("delivery_return_completed_files_to_production", withVersion(order, {
  p_items: fileIds.map((id) => ({ file_id: id, correction_note: reason })),
}));

// "Enterado": Entrega saw that somebody else handed it over.
export const acknowledgeHandover = (orderId) => supabase.rpc("acknowledge_order_handover", { p_order_id: orderId });

// What Entrega sent back and is still in Producción: [{ order_id, returned_at, files: [{ name, reason }] }].
export const listCorrections = (orderIds) => supabase.rpc("get_delivery_corrections", { p_order_ids: orderIds });

// What the orders still owe: [{ order_id, code, balance }]. `code`: the one of the invoice.
export const listDebts = (orderIds) => supabase.rpc("get_delivery_debts", { p_order_ids: orderIds });

// What came back corrected and Entrega has not opened yet: [{ order_id, returned_at }].
export const listCorrected = (orderIds) => supabase.rpc("get_pending_delivery_rework_return_badges", { p_order_ids: orderIds });
export const acknowledgeCorrected = (orderId) => supabase.rpc("acknowledge_delivery_rework_return", { p_order_id: orderId });
