// Whoever attends creates an order with only the client, the priority and an optional delivery date: Diseño completes the rest
// (docs/architecture.md). `orderId` is also the idempotency key, so a retry never creates the order twice.
// `designerId`: who has it, when Administración creates it already in Diseño (ADR 0015).
import { supabase } from "../../supabaseClient";
import { ORDER_STATUS, PAYMENT_STATUS } from "../utils/constants";

export const createSellerOrder = ({ orderId, client, urgent, deliveryDate, userId, isSemiAdmin, designerId = null }) => supabase.rpc(
  designerId ? "admin_create_order" : isSemiAdmin ? "semi_admin_create_order_with_client" : "create_seller_order_with_file_specifications",
  {
    p_idempotency_key: orderId,
    p_order: {
      id: orderId,
      client_id: client.id,
      client_name: String(client.name || "").trim(),
      client_contact: String(client.phone || "").trim() || null,
      invoice_number: "",
      invoice_assignment_mode: "cashier",
      description: null,
      material: "",
      termination_type: null,
      order_type: urgent ? "orden 911" : "orden normal",
      order_design_type: "INTERNAL_DESING",
      delivery_date: deliveryDate || null,
      status: ORDER_STATUS.PENDING,
      payment_status: PAYMENT_STATUS.PENDING,
      seller_id: userId,
      created_by: userId,
      order_file_url: null,
    },
    ...(isSemiAdmin ? { p_client: null } : {}),
    ...(designerId ? { p_stage: "design", p_person: designerId } : { p_production_files: [], p_asset_refs: [] }),
  },
);
