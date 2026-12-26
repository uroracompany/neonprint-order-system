// What Administración does with one order. Each function answers { data, error }.
import { supabase } from "../../supabaseClient";
import { executeAdminOrderCommand } from "../utils/adminOrderCommands";

/** What the database lets an administrator do with the order now, and why not the rest. */
export const readOrderCatalog = (orderId) => supabase.rpc("admin_get_order_command_catalog", { p_order_id: orderId });

// These commands say in words that someone changed the order first; the pages look for the code of the others.
const withStaleCode = (error) => (/cambi[oó] mientras/i.test(error?.message || "") ? Object.assign(error, { code: "ORDER_STALE" }) : error);

/** Runs one of the actions of the catalogue. `reason`: { category, detail }, which stays in the history. */
export async function runOrderCommand(order, action, { payload, reason }) {
  try {
    const data = await executeAdminOrderCommand(supabase, {
      orderId: order.id,
      action,
      payload,
      reasonCategory: reason.category,
      reasonDetail: reason.detail,
      expectedUpdatedAt: order.updated_at,
    });
    return { data, error: null };
  } catch (error) {
    return { data: null, error: withStaleCode(error) };
  }
}

/** `changes`: with the names of the database. */
export async function editOrder(order, changes) {
  const { data, error } = await supabase.rpc("admin_edit_order_with_file_specifications", {
    p_order_id: order.id,
    p_expected_updated_at: order.updated_at,
    p_changes: changes,
    p_new_production_files: [],
    p_removed_file_urls: [],
    p_idempotency_key: globalThis.crypto.randomUUID(),
  });
  return { data, error: error && withStaleCode(error) };
}
