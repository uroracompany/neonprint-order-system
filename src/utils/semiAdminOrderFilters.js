// Counters, scopes, search and order of the list of a Semi-Administrador. The page already has the orders, so this works without
// asking the server again.
import { isUrgentOrder } from "./constants";
import { getStartOfToday } from "./deliveryDate";
import { getHandover } from "./handover";
import { getDeliveryDateKey, isOrderOverdue } from "./orderDeadline";
import { matchesOrderText } from "./orderListFilters";
import { getSemiAdminStage, isOwnOfSemiAdmin } from "./semiAdminOrderRules";
import { SEMI_ADMIN_STAGES } from "./semiAdminOrderView";
import { getReturnedFiles } from "./orderStage";
import { getNow } from "./serverTime";

/** `mine`: they have something to do in it. `own`: they created, sold or designed it. */
export const SEMI_ADMIN_SCOPES = [
  { value: "mine", label: "Me toca" },
  { value: "own", label: "Mis órdenes" },
  { value: "all", label: "Todas" },
];

/** The files that they designed and also make, in the same choice. */
export const OWN_WORK = { value: "work", label: "Por producir" };

const getDeliveredAt = (order) => new Date(getHandover(order)?.at || order.delivered_at || order.updated_at).getTime();
const isOver = (order) => ["done", null].includes(getSemiAdminStage(order));
/** What the list works with: what is still going on and what was delivered today. The rest is only found with the search. */
export const isCurrent = (order, now = getNow()) => {
  if (order.is_archived || order.is_archived_admin) return false;
  return !isOver(order) || (getSemiAdminStage(order) === "done" && getDeliveredAt(order) >= getStartOfToday(now).getTime());
};

const isInScope = (view, scope, actorId) => (
  scope === "all" || (scope === "own" ? isOwnOfSemiAdmin(view.order, actorId) : view.isMine)
);

// The 911 first and then by date; what has no date goes after, and what is over at the end, from the newest.
const getDay = (order) => getDeliveryDateKey(order.delivery_date) || "9999";
function byTurn({ order: one }, { order: other }) {
  if (isOver(one) !== isOver(other)) return isOver(one) ? 1 : -1;
  if (isOver(one)) return getDeliveredAt(other) - getDeliveredAt(one);
  return isUrgentOrder(other) - isUrgentOrder(one) || getDay(one).localeCompare(getDay(other)) || String(one.created_at).localeCompare(String(other.created_at));
}

/** `views`: presentSemiAdminOrder. A search looks in all of them, whatever scope or stage is pressed. `firstId` goes before the others. */
export function filterSemiAdminOrders(views, { search = "", scope = "mine", stage = "", actorId, firstId = null }) {
  // Producción sent back a file that they designed.
  const waitsForMe = ({ order }) => order.designer_id === actorId && getReturnedFiles(order).length > 0;
  return views.filter((view) => (search
    ? matchesOrderText(view.order, search, [view.order.invoice_number])
    : isCurrent(view.order) && isInScope(view, scope, actorId) && (!stage || view.step === stage)
  )).sort((one, other) => (other.id === firstId) - (one.id === firstId) || waitsForMe(other) - waitsForMe(one) || byTurn(one, other));
}

/** How many there are in each scope, and in each stage of the chosen one with how many of them are late. */
export function summarizeSemiAdminOrders(views, { scope, actorId }) {
  const current = views.filter((view) => isCurrent(view.order));
  const inScope = current.filter((view) => isInScope(view, scope, actorId));
  return {
    scopes: Object.fromEntries(SEMI_ADMIN_SCOPES.map(({ value }) => [value, current.filter((view) => isInScope(view, value, actorId)).length])),
    stages: Object.fromEntries(SEMI_ADMIN_STAGES.map(({ id }) => {
      const orders = inScope.filter((view) => view.step === id).map((view) => view.order);
      return [id, { total: orders.length, late: id === "done" ? 0 : orders.filter((order) => isOrderOverdue(order)).length }];
    })),
  };
}
