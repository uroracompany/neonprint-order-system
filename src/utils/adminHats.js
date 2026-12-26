// The roles ("sombreros") with which Administración works an order, whoever has it (ADR 0015). The database checks every step
// again; this only decides what the screens offer.
import { ORDER_STATUS, isOrderStatus } from "./constants";
import { INVOICE_STATUS, isInvoiceAuthorized } from "./invoiceRules";
import { isExternalDesign } from "./orderPresentation";
import { getHolderIds, getSemiAdminStage, isAuthorizedInQuote } from "./semiAdminOrderRules";

const HATS = [
  { key: "sales", label: "Ventas" },
  { key: "design", label: "Diseño" },
  { key: "quote", label: "Caja" },
  { key: "production", label: "Producción" },
  { key: "delivery", label: "Entrega" },
];
const PLACES = HATS.map((hat) => hat.key);
export const getHatLabel = (key) => HATS.find((hat) => hat.key === key).label;

/**
 * { now, roles, isOver }: the role that has the next step and the ones the order went through, in their order. Null when nobody
 * works the order: it is cancelled, blocked or archived.
 */
export function getHats(order, invoice) {
  const stage = getSemiAdminStage(order);
  if (!stage || order.operational_status === "blocked" || order.is_archived || order.is_archived_admin) return null;
  const isOver = stage === "done";
  const place = isOver ? "delivery" : stage;
  // Once Caja said yes, whoever prepared the order sends it to Producción.
  const isAuthorized = isAuthorizedInQuote(order, invoice);
  return {
    now: isAuthorized ? (isExternalDesign(order) ? "sales" : "design") : place,
    // When the client brought the design nobody has it in Diseño, but its files and its work are still changed there.
    roles: HATS.filter(({ key }) => PLACES.indexOf(key) <= PLACES.indexOf(place) || (key === "design" && isExternalDesign(order))),
    isOver,
  };
}

/** "La tienes tú", "La tiene Mónica Pérez"; in Producción, whoever makes each part. For an order that is not over. */
export function describeHolder(order, hat, { names, userId }) {
  if (hat === "production") {
    const makers = [...new Set((order.order_production_assignments || []).map((item) => names[item.assigned_to]).filter(Boolean))];
    return makers.length ? `La ${makers.length === 1 ? "hace" : "hacen"} ${new Intl.ListFormat("es").format(makers)}` : "Nadie la hace todavía";
  }
  const id = getHolderIds(order)[hat];
  if (!id) return "Nadie la tiene todavía";
  return id === userId ? "La tienes tú" : `La tiene ${names[id] || `alguien de ${getHatLabel(hat)}`}`;
}

/** Caja has the invoice and has not collected it: it can still be corrected. */
export const canCorrectInvoice = (order, invoice) => isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE) && invoice?.status === INVOICE_STATUS.SENT;
/** What Administración changes with the role of Diseño: the work and the Voucher until it is delivered, the files until Entrega. */
export const getDesignRights = (order, invoice) => {
  const stage = getSemiAdminStage(order);
  return { work: stage !== "done", files: !["delivery", "done"].includes(stage), invoice: canCorrectInvoice(order, invoice) };
};
/** Why the client of an order cannot be changed any more; empty when it can. */
export const getClientLock = (invoice) => (isInvoiceAuthorized(invoice) ? "Su factura ya está cobrada, así que el cliente no se cambia." : "");

/** What changes in the page of a role that the order already left: `now` keeps it. For SellerOrderPage and DesignerOrderPage. */
export function getCorrection(hat, { now, isOver }, order) {
  const place = getHatLabel(now);
  const title = hat === "sales" ? "Cliente, entrega y prioridad" : getDesignRights(order).files ? "Trabajo, Voucher y archivos" : "Trabajo y Voucher";
  return {
    summary: isOver
      ? { eyebrow: "Ya se entregó", title: `Lo que hizo ${getHatLabel(hat)}`, detail: "Aquí solo se consulta." }
      : { eyebrow: `Corriges lo de ${getHatLabel(hat)}`, title, detail: `La orden sigue en ${place}. Nadie tiene que devolverla.` },
    primary: { key: "hat_now", label: `Volver a ${place}` },
    checks: [],
    actions: hat === "sales" && !isOver ? [{ key: "edit", label: "Editar", icon: "edit" }] : [],
    menu: [],
  };
}
