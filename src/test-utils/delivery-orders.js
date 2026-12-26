// Orders of an invented person of Entrega ("yo") for the tests of Entrega and of whoever hands an order over.
import { ORDER_ID, makeWorkFile } from "./production-work";

export { ORDER_ID };
export const NOW = new Date("2026-12-26T16:00:00Z");

// An order that is finished and paid, unless `order` says otherwise.
export const makeDeliveryOrder = (order = {}, files = [makeWorkFile("Banner", { status: "completed" })]) => ({
  id: ORDER_ID,
  client_name: "Liga Norte",
  client_contact: "8095550142",
  description: "24 camisetas blancas",
  status: "in_Completed",
  payment_status: "pagado",
  order_type: "orden normal",
  operational_status: "active",
  delivery_date: "2026-12-28",
  created_at: "2026-12-26T12:00:00Z",
  updated_at: "v1",
  tracking_token: "token",
  delivery_id: "yo",
  designer_id: "monica",
  seller_id: "carla",
  created_by: "carla",
  order_production_files: files,
  delivery_confirmations: [],
  ...order,
});

/** What was written when it was handed over. By default Mónica, of Diseño, gave it to the client today. */
export const makeHandover = (more = {}) => ({
  order_id: ORDER_ID, assigned_delivery_id: "yo", executor_type: "designer", executor_name: "Mónica Pérez", receiver_type: "client", receiver_name: null,
  delivery_comment: null, confirmed_by: "monica", confirmed_at: "2026-12-26T14:42:00Z", acknowledged_at: null, ...more,
});
export const makeDelivered = (order = {}, handover = {}) => makeDeliveryOrder({
  status: "in_Delivered", delivered_at: "2026-12-26T14:42:00Z", delivery_confirmations: handover ? [makeHandover(handover)] : [], ...order,
});
