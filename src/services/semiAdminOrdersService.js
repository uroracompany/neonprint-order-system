// The steps a Semi-Administrador takes with any order. Each one is a database function that checks the permissions, the stage and
// the version of the order again; these wrappers return its original { data, error }. What they do with the stage they have goes
// with the services of that section.
import { supabase } from "../../supabaseClient";
import { SEMI_ADMIN_ORDER_SELECT } from "../utils/orderListSelect";
import { getSemiAdminStage } from "../utils/semiAdminOrderRules";

const runCommand = (order, action, payload) => supabase.rpc("semi_admin_execute_order_command", {
  p_order_id: order.id,
  p_action: action,
  p_payload: payload,
  p_expected_updated_at: order.updated_at,
});

export const sendToDesign = (order, designerId) => runCommand(order, "send_to_designer", { target_user_id: designerId });

/** From Diseño, or from Pendientes when the client brought the design. */
export const sendToQuote = (order, quoteId) => (getSemiAdminStage(order) === "design"
  ? runCommand(order, "send_design_to_quote", { quote_id: quoteId })
  : runCommand(order, "send_to_quote", { target_user_id: quoteId }));

/** Gives the stage it is in to a person. `reason`: needed when somebody else loses it. */
export const changeHolder = (order, personId, reason = "") => runCommand(order, "stage_responsibility", {
  stage: getSemiAdminStage(order),
  assignee_id: personId,
  ...(reason ? { reason } : {}),
});

export const returnDesignToSales = (order, reason) => runCommand(order, "return_design_to_sales", { reason });

/** The client, the day or the invoice number of an order that is not in Caja yet. */
export const updateOrder = (order, changes) => runCommand(order, "update_order", { changes });

export const cancelOrder = (order, reason) => supabase.rpc("semi_admin_cancel_owned_unpaid_order", {
  p_order_id: order.id,
  p_reason: reason,
  p_expected_updated_at: order.updated_at,
});

const MAX_FOUND = 40;
const CODE = /^#?([0-9a-f]{4,8})$/i;
// The first digits of the number of an order, as a range of ids.
const getIdRange = (digits) => ["0", "f"].map((filler) => `${digits.toLowerCase().padEnd(8, filler)}-${filler.repeat(4)}-${filler.repeat(4)}-${filler.repeat(4)}-${filler.repeat(12)}`);

/**
 * Any order, also the ones that are over: by its client, phone, invoice number or number. `select`: what is read of each one.
 * `mine`: { [column]: userId }, to look only among the ones of a person.
 */
export function searchOrders(text, select = SEMI_ADMIN_ORDER_SELECT, mine = {}) {
  // What has a meaning in the filter is taken as "anything".
  const pattern = `"%${text.replace(/[%_\\"(),]/g, "_")}%"`;
  const conditions = ["client_name", "client_contact", "invoice_number"].map((column) => `${column}.ilike.${pattern}`);
  const code = text.match(CODE);
  if (code) {
    const [from, to] = getIdRange(code[1]);
    conditions.push(`and(id.gte.${from},id.lte.${to})`);
  }
  return supabase.from("orders").select(select).match(mine).or(conditions.join(",")).order("created_at", { ascending: false }).limit(MAX_FOUND);
}
