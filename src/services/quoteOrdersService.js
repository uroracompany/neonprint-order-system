// What Control de caja still does with the orders of before the invoices. Each step is a database function that checks the
// permissions, the stage and the version of the order again; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";

/** The rest of an order that went to Producción with a part paid. `status`: "pagado", or "credito" for what the client owes. */
export const completePayment = (order, status) => supabase.rpc("quote_resolve_production_partial_payment_cashier", {
  p_order_id: order.id,
  p_target_status: status,
  p_expected_updated_at: order.updated_at,
});

export const linkOrderClient = (order, client) => supabase.rpc("quote_link_order_client", {
  p_order_id: order.id,
  p_client_id: client.id,
});
