// Counters, scopes, search and order of the list of Administración. The page already has the orders, so this works without asking
// the server again.
import { isUrgentOrder } from "./constants";
import { getHandover } from "./handover";
import { getDeliveryDateKey } from "./orderDeadline";
import { matchesOrderText } from "./orderListFilters";
import { SEMI_ADMIN_STAGES } from "./semiAdminOrderView";

/** How long a delivered order stays in the list. The older ones are found with the search. */
export const RECENT_DAYS = 30;

export const ADMIN_SCOPES = [
  { value: "run", label: "En curso" },
  { value: "mine", label: "Las mías" },
  { value: "late", label: "Atrasadas" },
  { value: "stuck", label: "Sin moverse" },
  { value: "owes", label: "Por cobrar" },
  { value: "all", label: "Todas" },
];

/** The list with every order, nothing chosen. */
export const ALL_ORDERS = { scope: "all", stage: "", search: "" };

const isOver = (view) => !view.step || view.step === "done";
const SCOPE_RULES = {
  run: (view) => !isOver(view),
  mine: (view) => view.isMine && !isOver(view),
  late: (view) => view.delivery.late,
  stuck: (view) => view.isStalled,
  owes: (view) => view.owes,
  all: () => true,
};
// What the list works with; the rest was found by a search.
const isCurrent = ({ order, step }) => Boolean(step) && !order.is_archived && !order.is_archived_admin;

const getDeliveredAt = ({ order }) => new Date(getHandover(order)?.at || order.delivered_at || order.updated_at).getTime();
const getDay = ({ order }) => getDeliveryDateKey(order.delivery_date) || "9999";
// The 911 first and then by date; what has no date goes after, and what is over at the end, from the newest.
function byTurn(one, other) {
  if (isOver(one) !== isOver(other)) return isOver(one) ? 1 : -1;
  if (isOver(one)) return getDeliveredAt(other) - getDeliveredAt(one);
  return isUrgentOrder(other.order) - isUrgentOrder(one.order)
    || getDay(one).localeCompare(getDay(other))
    || String(one.order.created_at).localeCompare(String(other.order.created_at));
}

/** `views`: presentAdminOrder. The ones that match a search, whatever scope or stage is pressed. */
export const findAdminOrders = (views, search) => (
  search ? views.filter(({ order }) => matchesOrderText(order, search, [order.invoice_number])).sort(byTurn) : []
);

export const filterAdminOrders = (views, { search = "", scope = "run", stage = "" }) => (search
  ? findAdminOrders(views, search)
  : views.filter((view) => isCurrent(view) && SCOPE_RULES[scope](view) && (!stage || view.step === stage)).sort(byTurn));

/** How many there are in each scope, and in each stage of the chosen one with how many of them are late. */
export function summarizeAdminOrders(views, scope = "run") {
  const current = views.filter(isCurrent);
  // The delivered ones are always counted, although "En curso" leaves them out.
  const inScope = current.filter((view) => SCOPE_RULES[scope](view) || (scope === "run" && view.step === "done"));
  return {
    scopes: Object.fromEntries(ADMIN_SCOPES.map(({ value }) => [value, current.filter(SCOPE_RULES[value]).length])),
    stages: Object.fromEntries(SEMI_ADMIN_STAGES.map(({ id }) => {
      const found = inScope.filter((view) => view.step === id);
      return [id, { total: found.length, late: found.filter((view) => view.delivery.late).length }];
    })),
  };
}
