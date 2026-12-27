// How a list of orders that is already in the browser is searched and filtered, the same in every section
// (designerOrderFilters.js, quoteOrderFilters.js).
import { isUrgentOrder } from "./constants";
import { getOrderCode } from "./orderStage";

export const plainText = (value) => String(value || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const digits = (value) => String(value || "").replace(/\D/g, "");

// `values`: where the text is looked for. `phone`: found with or without its dashes.
export function matchesText(search, values, phone) {
  const text = plainText(search).trim().replace(/\s+/g, " ");
  if (!text) return true;
  const number = digits(text);
  return values.some((value) => plainText(value).includes(text)) || (number.length >= 3 && digits(phone).includes(number));
}

// `values`: what else the section looks for, besides the client, the work and the number of the order.
export const matchesOrderText = (order, search, values = []) => (
  matchesText(search, [order.client_name, order.description, order.material, order.id, getOrderCode(order), ...values], order.client_contact)
);

export const matchesPriority = (order, priority) => priority === "all" || isUrgentOrder(order) === (priority === "urgent");

// By the state of the delivery date: getOrderDeadlineState(order).
export const matchesDelivery = {
  all: () => true,
  today: ({ deliveryDate, today }) => deliveryDate === today,
  overdue: ({ isOverdue }) => isOverdue,
  unset: ({ deliveryDate }) => !deliveryDate,
};

// The clients of the orders in the list, by name, to filter by one of them.
export function getOrderClients(orders) {
  const names = new Map();
  orders.forEach((order) => {
    if (order.client_id && !names.has(order.client_id)) names.set(order.client_id, order.client_name || "Sin nombre");
  });
  return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "es"));
}

// What the filters of priority and delivery offer.
export const ALL_ORDERS = { value: "all", label: "Todas" };
export const PRIORITY_OPTIONS = [ALL_ORDERS, { value: "normal", label: "Normal" }, { value: "urgent", label: "911" }];
export const DELIVERY_OPTIONS = [
  ALL_ORDERS,
  { value: "today", label: "Hoy" },
  { value: "overdue", label: "Atrasadas" },
  { value: "unset", label: "Por definir" },
];
