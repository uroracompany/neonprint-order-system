// What Inicio takes from the orders and from the money together: what needs care today, and how many there are in each stage.
import { LOST_AFTER_DAYS, countOf } from "./businessSummaryView";
import { formatMoney } from "./money";
import { SEMI_ADMIN_STAGES } from "./semiAdminOrderView";

const AREA_OF = Object.fromEntries(SEMI_ADMIN_STAGES.map(({ id, area }) => [id, area]));
const isCurrent = ({ order, step }) => Boolean(step) && step !== "done" && !order.is_archived && !order.is_archived_admin;
const byDate = (one, other) => String(one.order.delivery_date).localeCompare(String(other.order.delivery_date));

/**
 * What needs care today, the worst first: [{ key, icon, isSerious, title, text, label, go }]. `go` is where its button leads:
 * { tab, scope, stage, filter }, a part of Administración with what it shows.
 */
export function getCareCards(views, { old, gone }) {
  const running = views.filter(isCurrent);
  const late = running.filter((view) => view.delivery.late).sort(byDate);
  const stuck = running.filter((view) => view.isStalled).sort((one, other) => other.holder.days - one.holder.days);
  return [
    old && {
      key: "debts",
      icon: "receipt",
      isSerious: true,
      title: `${formatMoney(old.amount)} ${old.count === 1 ? "lleva" : "llevan"} más de 60 días sin cobrarse`,
      text: `${countOf(old.count, "factura")}. La más vieja es de ${old.oldest.client_name}: ${countOf(old.oldest.days, "día")}.`,
      label: "Ver a quién cobrar",
      go: { tab: "credits" },
    },
    late.length > 0 && {
      key: "late",
      icon: "clock",
      isSerious: true,
      title: countOf(late.length, "orden atrasada", "órdenes atrasadas"),
      text: `La más vieja es de ${late[0].client}. Está en ${AREA_OF[late[0].step]}${late[0].holder.isPerson ? `, con ${late[0].holder.name}` : ""}.`,
      label: "Ver atrasadas",
      go: { tab: "orders", scope: "late" },
    },
    stuck.length > 0 && {
      key: "stuck",
      icon: "back",
      title: `${countOf(stuck.length, "orden lleva", "órdenes llevan")} más de 7 días sin moverse`,
      text: `${stuck.length > 1 ? "La que más espera" : "Esa orden"} es de ${stuck[0].client}, en ${AREA_OF[stuck[0].step]}.`,
      label: "Ver detenidas",
      go: { tab: "orders", scope: "stuck" },
    },
    gone.length > 0 && {
      key: "gone",
      icon: "people",
      title: gone.length === 1 ? "1 buen cliente no ha vuelto" : `${gone.length} buenos clientes no han vuelto`,
      text: `${gone.length === 1 ? "Compraba seguido y lleva" : "Compraban seguido y llevan"} más de ${LOST_AFTER_DAYS} días sin pedir.`,
      label: "Ver clientes",
      go: { tab: "clients", filter: "gone" },
    },
  ].filter(Boolean);
}

/** How many orders each stage has now and how many are late, for HorizontalBars. */
export const getStageRows = (views) => SEMI_ADMIN_STAGES.filter(({ id }) => id !== "done").map(({ id, area, color }) => {
  const orders = views.filter((view) => isCurrent(view) && view.step === id);
  const late = orders.filter((view) => view.delivery.late).length;
  return { key: id, name: area, stage: color, value: orders.length, text: orders.length, note: late ? countOf(late, "atrasada") : "" };
});
