// The form of an order in Diseño, for a new one and for one that exists (components/designer/DesignerOrderWindow.jsx).
import { isUrgentOrder } from "./constants";
import { isPastDeliveryDateChange, getDeliveryDateKey } from "./deliveryDate";

const listFormat = new Intl.ListFormat("es", { type: "conjunction" });
const written = (value) => String(value || "").trim();

// What the form shows of an order; without one, the values a new order starts with.
export const getOrderFormValues = (order, client = null) => ({
  client: order?.client_id ? { id: order.client_id, name: order.client_name, phone: order.client_contact } : client,
  urgent: isUrgentOrder(order),
  deliveryDate: getDeliveryDateKey(order?.delivery_date),
  description: String(order?.description || ""),
});

// Only what the person changed, with the names of the database. The images go apart, because they are uploaded first.
export function getOrderFormChanges(order, values) {
  const saved = getOrderFormValues(order);
  return {
    ...(values.client && values.client.id !== saved.client?.id ? { client_id: values.client.id } : {}),
    ...(values.urgent !== saved.urgent ? { order_type: values.urgent ? "orden 911" : "normal" } : {}),
    ...(values.deliveryDate !== saved.deliveryDate ? { delivery_date: values.deliveryDate || null } : {}),
    ...(written(values.description) !== written(saved.description) ? { description: written(values.description) } : {}),
  };
}

// "Falta el cliente, el trabajo y el voucher", or empty when the order can be saved. An order that Ventas sent without its
// work or its voucher can be saved in parts, but what it already has cannot be left empty.
export function describeOrderFormGaps({ client, description }, { order = null, hasVoucher }) {
  const missing = [
    !client && "el cliente",
    !written(description) && (!order || written(order.description)) && "el trabajo",
    !order && !hasVoucher && "el voucher",
  ].filter(Boolean);
  return missing.length ? `Falta ${listFormat.format(missing)}` : "";
}

export const getDeliveryProblem = ({ deliveryDate }, order) => (
  isPastDeliveryDateChange(deliveryDate, order?.delivery_date) ? "La fecha de entrega ya pasó. Elige hoy o un día después." : ""
);
