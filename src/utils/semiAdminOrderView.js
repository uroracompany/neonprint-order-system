// One order as a Semi-Administrador sees it: who has it, what comes next and which button does it. The steps of Diseño, Caja and
// Entrega are the ones of those sections; here is only whose they are. The components only draw this, and the page runs the
// action whose key it returns.
import { presentDesignerOrder } from "./designerOrderView";
import { canDeliver, describeHandover, getDeliverAction, getDeliverSummary, getHandover, getHandoverFacts, isOwnToDeliver } from "./handover";
import { getInvoiceStep, getWritingNotice } from "./invoiceView";
import { canCompleteInvoicedOrder, canWriteInvoice, getRulingInvoice, isInReview } from "./invoiceRules";
import { getClosedReason, getFirstName, getLinkButton, getPriorityAction, getStoppedSummary, isExternalDesign, presentOrder } from "./orderPresentation";
import { formatMoment, getReturnReason, getReturnedFiles, getStoppedWork } from "./orderStage";
import { getQuotePage, presentQuoteOrder } from "./quoteOrderView";
import {
  canChangeHolder,
  canCollectInvoice,
  canCollectOrder,
  canSendToProduction,
  getHolderId,
  getHolderIds,
  getSemiAdminStage,
  getSender,
  isAuthorizedInQuote,
  isOwnOfSemiAdmin,
} from "./semiAdminOrderRules";
import { canCancelOrder, canSellerEditOrder, isOwnOrder } from "./sellerOrderRules";
import { getNow } from "./serverTime";

export const SEMI_ADMIN_STAGES = [
  { id: "sales", label: "Pendientes", title: "Pendiente", area: "Atención", color: "sales" },
  { id: "design", label: "Diseño", title: "Diseño", area: "Diseño", color: "design" },
  { id: "quote", label: "Caja", title: "Caja", area: "Caja", color: "quote" },
  { id: "production", label: "Producción", title: "Producción", area: "Producción", color: "production" },
  { id: "delivery", label: "Entrega", title: "Lista para entregar", area: "Entrega", color: "delivery" },
  { id: "done", label: "Entregadas", title: "Entregada", area: "Entrega", color: "delivery" },
];
const STAGE_OF = Object.fromEntries(SEMI_ADMIN_STAGES.map((stage) => [stage.id, stage]));
export const getAreaName = (order) => STAGE_OF[getSemiAdminStage(order)]?.area || "";

const off = (label, reason = "", words = {}) => ({ action: { key: null, label, disabled: true, reason }, ...words });
const mine = (action, words = {}) => ({ isMine: true, action, ...words });

const canCompleteFiles = (order, { actorId, invoice }) => canCompleteInvoicedOrder(order, invoice, actorId);

/** Whether the open order is worked with the screen of Diseño: it is theirs there, its files are completed while Caja collects, or Producción returned one. */
export const isDesignedBy = (order, { actorId, invoice }) => (
  order.designer_id === actorId
  && (getSemiAdminStage(order) === "design" || canCompleteFiles(order, { actorId, invoice }) || getReturnedFiles(order).length > 0)
);

// ---------------------------------------------------------------------------------------------------------------------
// What comes next: { isMine, action, title, detail, short }. `short` goes beside whoever has it.
// ---------------------------------------------------------------------------------------------------------------------
function getTakeStep(order, { names }) {
  const { area } = STAGE_OF[getSemiAdminStage(order)];
  const holder = names[getHolderId(order)];
  return {
    action: { key: "take", label: `Tomar ${area}`, quiet: true },
    title: getHolderId(order) ? `La tiene ${holder || area}` : `${area} no la ha tomado`,
    detail: `Si hace falta, puedes tomar ${area} y seguir tú.${holder ? ` ${getFirstName(holder)} recibirá un aviso con el motivo.` : ""}`,
  };
}

// The step of the section that has it, when the section is this person.
const getSectionStep = (view, words = {}) => (
  view.primary.disabled ? off(view.primary.label, view.primary.reason, { short: view.primary.reason || view.notice, ...words }) : mine(view.primary, { short: view.notice, ...words })
);

const STEPS = {
  sales(order, { actorId, invoice, invoicesOn, handoff }) {
    if (!isOwnOrder(order, actorId)) return off("Pendiente", "", { title: "Quien la creó la está preparando" });
    const returned = getReturnReason(order);
    if (!isExternalDesign(order)) {
      return mine({ key: "send_to_designer", label: "Enviar a Diseño" }, {
        title: "Enviarla a Diseño",
        short: returned || "Falta decir quién la diseña",
        detail: "Puedes enviarla a otra persona o quedarte tú con ella.",
      });
    }
    if (handoff) return mine({ key: "return_to_cashier", label: "Regresar a Caja" }, { title: "Regresarla a Caja", short: returned || "Caja la devolvió", detail: handoff.return_reason });
    if (canWriteInvoice(order, invoice, { enabled: invoicesOn, actorId })) {
      return mine(getInvoiceStep(invoice), { title: getInvoiceStep(invoice).label, short: returned || getWritingNotice(invoice), detail: "Va a Caja con su factura." });
    }
    return mine({ key: "send_to_quote", label: "Enviar a Caja" }, { title: "Enviarla a Caja", short: returned || "El cliente trajo el diseño", detail: "El cliente trajo el diseño, así que no pasa por Diseño." });
  },
  design(order, context) {
    if (order.designer_id === context.actorId) return getSectionStep(presentDesignerOrder(order, context));
    if (canChangeHolder(order)) return getTakeStep(order, context);
    return off("En Diseño", "Ya tiene archivos, así que Diseño no se puede cambiar", { detail: "Ya tiene archivos, así que Diseño no se puede cambiar." });
  },
  quote(order, context) {
    const { actorId, invoice, names } = context;
    if (isAuthorizedInQuote(order, invoice)) {
      if (order.designer_id === actorId) return getSectionStep(presentDesignerOrder(order, context), { title: "Enviarla a Producción" });
      if (canSendToProduction(order, actorId)) {
        return mine({ key: "route_production", label: "Enviar a Producción" }, { title: "Envíala a Producción", short: "Caja ya autorizó", detail: "Caja ya autorizó. Cada área recibe sus archivos." });
      }
      const designer = names[order.designer_id];
      return off("En Caja", "", { title: "Caja ya autorizó", short: "Falta enviarla a Producción", detail: `Falta que ${designer || "Diseño"} la envíe a Producción.` });
    }
    if (canCollectInvoice(order, invoice, actorId)) {
      if (isInReview(invoice)) return mine({ key: "collect", label: "Revisar factura" }, { title: `Revisa la factura ${invoice.code}`, short: "Espera en Control de facturación", detail: "Con su código de facturación ya se puede cobrar." });
      return mine({ key: "collect", label: "Cobrar factura" }, { title: `Cobra la factura ${invoice.code}`, short: "Falta cobrar la factura", detail: "Al registrar el pago, la orden queda autorizada." });
    }
    // Its files are completed while Caja collects.
    const design = canCompleteFiles(order, context) ? presentDesignerOrder(order, context) : null;
    if (design && !design.primary.disabled) return mine(design.primary, { short: design.notice });
    if (order.quote_id === actorId) return getSectionStep(presentQuoteOrder(order, { actorId }));
    if (canChangeHolder(order)) return getTakeStep(order, context);
    return off("En Caja", "Ya tiene un pago, así que Caja no se puede cambiar", { detail: "Ya tiene un pago, así que Caja no se puede cambiar." });
  },
  production(order, context) {
    const reason = getReturnReason(order);
    if (reason && order.designer_id === context.actorId) return getSectionStep(presentDesignerOrder(order, context));
    if (reason) return off("En Producción", "", { title: "Un archivo espera a Diseño", detail: reason });
    const work = getStoppedWork(order);
    if (work) return off("En Producción", "", { title: work.title, detail: work.reason });
    return off("En Producción", "", { title: "Se está produciendo", detail: "Producción la trabaja. Te avisamos cuando esté lista." });
  },
  delivery(order, context) {
    const { actorId, invoice, names } = context;
    const isTheirs = isOwnToDeliver(order, { actorId, role: "semi_admin" });
    if (canDeliver(order, { actorId, role: "semi_admin" })) {
      const isHolder = order.delivery_id === actorId;
      const holder = names[order.delivery_id];
      return mine(getDeliverAction(order), {
        title: "Entregarla al cliente",
        short: isHolder ? "Lista para el cliente" : "Puedes entregarla tú",
        detail: isHolder ? "" : `${holder ? `La tiene ${holder}, de Entrega.` : "Está en Entrega."} Si la entregas tú, recibe el aviso.`,
      });
    }
    const { title, detail } = getDeliverSummary(order, { debt: invoice });
    const collect = canCollectInvoice(order, invoice, actorId) ? { key: "collect", label: "Cobrar el resto" }
      : canCollectOrder(order, invoice, actorId) ? { key: "pay", label: "Completar pago" } : null;
    if (collect) return mine(collect, { title, short: "Falta completar el pago", detail: isTheirs ? "Cobra lo que queda y ya puedes entregarla." : "Cobra lo que queda para que se pueda entregar." });
    return isTheirs ? off("Falta el pago", "Falta completar el pago", { title, detail, short: "Falta completar el pago" }) : getTakeStep(order, context);
  },
  done: (order) => off("Entregada", "", { title: "Orden entregada", detail: getHandover(order) ? "" : describeHandover(order) }),
};

const OFF_LABELS = { sales: "Pendiente", design: "En Diseño", quote: "En Caja", production: "En Producción", delivery: "En Entrega" };
function getStep(order, context) {
  const stage = getSemiAdminStage(order);
  if (!stage) return off("Cancelada", String(order.cancellation_reason || "").trim());
  if (stage === "done") return STEPS.done(order);
  const closed = getClosedReason(order, order.is_archived || order.is_archived_admin);
  return closed ? off(OFF_LABELS[stage], closed, { short: closed }) : STEPS[stage](order, context);
}

// ---------------------------------------------------------------------------------------------------------------------
// Who has it
// ---------------------------------------------------------------------------------------------------------------------
// The box of the card: { name, text, isMe, isPerson }. `isPerson`: the name is of somebody, not of a section.
function getHolder(order, step, { actorId, names, invoice }) {
  const stage = getSemiAdminStage(order);
  if (!stage) return { name: "Cancelada", text: step.action.reason || "Esta orden se canceló" };
  if (stage === "done") {
    const handover = getHandover(order);
    if (!handover) return { name: "Entregada", text: formatMoment(order.delivered_at) };
    const isMe = handover.byId === actorId && !handover.isOutsider;
    return { name: isMe ? "La entregaste tú" : handover.name, text: isMe ? handover.moment.charAt(0).toUpperCase() + handover.moment.slice(1) : `La entregó ${handover.moment}`, isMe, isPerson: true };
  }
  if (stage === "production" && getReturnReason(order)) {
    const isMe = order.designer_id === actorId;
    return { name: isMe ? "La tienes tú" : names[order.designer_id] || "Producción", text: "Producción devolvió un archivo", isMe, isPerson: isMe || Boolean(names[order.designer_id]) };
  }
  if (stage === "production") return { name: "Producción", text: getStoppedWork(order)?.notice || (isOwnOfSemiAdmin(order, actorId) ? "Te avisamos cuando termine" : "La está trabajando") };
  // Caja already did its part, and the order waits for whoever prepared it.
  const sender = getSender(order, invoice);
  const { area } = STAGE_OF[sender ? sender.stage : stage];
  const holderId = sender ? sender.id : getHolderId(order);
  if (holderId === actorId) return { name: "La tienes tú", text: step.short || area, isMe: true, isPerson: true };
  const text = step.action.quiet ? "" : step.short;
  return holderId ? { name: names[holderId] || area, text: text || `${area} la tiene`, isPerson: true } : { name: "Por asignar", text: text || `Nadie de ${area} la ha tomado` };
}

/** The people of the order, for its card "Quién la tiene": [{ key, area, name, isMe, isNow, action }]. */
export function getHolders(order, { actorId, names, invoice }) {
  const now = getSender(order, invoice)?.stage || getSemiAdminStage(order);
  const canChange = now === getSemiAdminStage(order) && canChangeHolder(order);
  return Object.entries(getHolderIds(order))
    // An order whose client brought the design does not go through Diseño.
    .filter(([key, id]) => key !== "design" || id || !isExternalDesign(order))
    .map(([key, id]) => {
      const isNow = key === now;
      const isMe = Boolean(id) && id === actorId;
      const change = isMe ? { key: "pass", label: "Pasarla" } : { key: "take", label: "Tomarla" };
      return { key, area: STAGE_OF[key].area, name: isMe ? "Tú" : (id && (names[id] || STAGE_OF[key].area)) || "", isMe, isNow, action: isNow && canChange ? change : null };
    });
}

/**
 * One order for its card. `context`: { actorId, names, invoice, invoicesOn, handoff }: who looks, { [id]: name }, the invoice of
 * the order or null, whether new orders go with one, and the return of Caja that waits for this person.
 */
export function presentSemiAdminOrder(order, context) {
  const { now = getNow() } = context;
  const stage = getSemiAdminStage(order);
  const returned = Boolean(getReturnReason(order));
  const step = getStep(order, context);
  const base = presentOrder(order, { returned, now });
  return {
    ...base,
    step: stage,
    title: returned ? "Devuelta" : STAGE_OF[stage]?.title || base.title,
    delivery: stage === "done" || !stage ? { ...base.delivery, late: false } : base.delivery,
    isMine: Boolean(step.isMine),
    next: step,
    holder: getHolder(order, step, context),
    primary: step.action,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The open order
// ---------------------------------------------------------------------------------------------------------------------
/** What the top of any open order offers here besides its own buttons. */
export const getSemiAdminActions = (order, actorId) => (
  canCancelOrder(order, { isSemiAdmin: true, actorId }) ? [{ key: "cancel", label: "Cancelar orden", icon: "cancel" }] : []
);

function getSummary(view, context) {
  const { order, next, isMine, step } = view;
  const stopped = getStoppedSummary({ ...view, notice: next.action.reason }, {
    archived: order.is_archived || order.is_archived_admin,
    returnedBy: view.returned && isMine ? { name: context.handoff?.cashier_name, section: context.handoff ? "Caja" : "Diseño" } : null,
    reason: getReturnReason(order),
  });
  if (stopped) return stopped;
  const holderId = getHolderId(order);
  const eyebrow = isMine && holderId !== context.actorId && isOwnOfSemiAdmin(order, context.actorId) ? "Es tuya" : isMine ? "Te toca a ti" : STAGE_OF[step].title;
  const holder = context.names[holderId];
  return { eyebrow, title: next.title || (holderId ? `La tiene ${holder || STAGE_OF[step].area}` : `${STAGE_OF[step].area} no la ha tomado`), detail: next.detail || "" };
}

const canUse = (action) => !action.disabled;

/**
 * What the page of an order shows around its content: the dark card, its checks, its facts and the buttons. `hasUnsaved`: something
 * was written in the payment and it is not saved. The orders they have in Diseño use the page of that section.
 */
export function getSemiAdminPage(view, context, { hasUnsaved = false } = {}) {
  const { order, step, next } = view;
  const { actorId, invoice } = context;
  const link = getLinkButton(order);
  const priority = getPriorityAction(order);
  const canEdit = isOwnOrder(order, actorId) && canSellerEditOrder(order, true) && order.operational_status !== "blocked";
  const actions = [
    link,
    { key: "edit", label: "Editar", description: "Editar", icon: "edit", disabled: !canEdit },
    ...(priority ? [priority] : []),
    ...getSemiAdminActions(order, actorId),
  ].filter(canUse);

  // Caja without an invoice is worked here, as in its section.
  if (step === "quote" && order.quote_id === actorId && !getRulingInvoice(invoice) && !isAuthorizedInQuote(order, invoice)) {
    const quote = getQuotePage(presentQuoteOrder(order, { actorId }), { hasUnsaved });
    return { ...quote, actions, menu: quote.menu.filter((action) => action.key === "return") };
  }
  // What only waits has no button: the card already says where it is.
  const isWaiting = next.action.disabled && step !== "delivery";
  return {
    summary: getSummary(view, context),
    checks: [],
    facts: step === "done" ? getHandoverFacts(order, { names: context.names }) : undefined,
    primary: isWaiting ? null : next.action,
    actions,
    menu: [],
  };
}
