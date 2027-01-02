// One order as a Semi-Administrador sees it: who has it, what comes next and which button does it. The steps of Diseño, Producción
// and Entrega are the ones of those sections; here is only whose they are. Control de caja is never theirs (ADR 0023). The
// components only draw this, and the page runs the action whose key it returns.
import { presentDesignerOrder } from "./designerOrderView";
import { canDeliver, describeHandover, getDeliverAction, getDeliverSummary, getHandover, getHandoverFacts, isOwnToDeliver } from "./handover";
import { getRulingInvoice } from "./invoiceRules";
import { getCollectingNotice } from "./invoiceView";
import { STAGE_PLACES, getClosedReason, getFirstName, getLinkButton, getPriorityAction, getQuoteNotice, getStoppedSummary, isExternalDesign, presentOrder } from "./orderPresentation";
import { ORDER_STATUS } from "./constants";
import { formatMoment, getReturnReason, getReturnedFiles, getStoppedWork } from "./orderStage";
import { isPaidWaiting } from "./quoteOrderRules";
import { canCancelOrder, canChangeHolder, canPrepare, getHolderId, getHolderIds, getOwnFiles, getOwnFilesToDo, getSemiAdminStage, isOwnOfSemiAdmin } from "./semiAdminOrderRules";
import { getNow } from "./serverTime";

// `area`: as its people are called. What nobody took to Diseño yet only exists in old orders.
export const SEMI_ADMIN_STAGES = [
  { id: "sales", label: "Pendientes", title: "Pendiente", area: "La creó", color: "sales" },
  { id: "design", label: "Diseño", title: "Diseño", area: "Diseño", color: "design" },
  { id: "quote", label: "Control de caja", title: "Control de caja", area: "Control de caja", color: "quote" },
  { id: "production", label: "Producción", title: "Producción", area: "Producción", color: "production" },
  { id: "delivery", label: "Entrega", title: "Lista para entregar", area: "Entrega", color: "delivery" },
  { id: "done", label: "Entregadas", title: "Entregada", area: "Entrega", color: "delivery" },
];
/** Who has an order that nobody takes for themselves. */
export const SHARED = "Todo el equipo";
const STAGE_OF = Object.fromEntries(SEMI_ADMIN_STAGES.map((stage) => [stage.id, stage]));
export const getAreaName = (order) => STAGE_OF[getSemiAdminStage(order)]?.area || "";

const off = (label, reason = "", words = {}) => ({ action: { key: null, label, disabled: true, reason }, ...words });
const mine = (action, words = {}) => ({ isMine: true, action, ...words });

/** Whether the open order is worked with the screen of Diseño: they have it there until it goes to Producción, or Producción returned a file. */
export const isDesignedBy = (order, actorId) => Boolean(actorId) && order.designer_id === actorId
  && (["design", "quote"].includes(getSemiAdminStage(order)) || getReturnedFiles(order).length > 0);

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
  sales(order, { actorId }) {
    if (!canPrepare(order, actorId)) return off("Pendiente", "", { title: "Quien la creó la está preparando" });
    return mine({ key: "send_to_designer", label: "Enviar a Diseño" }, {
      title: "Enviarla a Diseño",
      short: getReturnReason(order) || "Falta decir quién la diseña",
      detail: "Puedes enviarla a otra persona o quedarte tú con ella.",
    });
  },
  design(order, context) {
    if (order.designer_id === context.actorId) return getSectionStep(presentDesignerOrder(order, context));
    if (canChangeHolder(order)) return getTakeStep(order, context);
    return off("En Diseño", "Ya tiene archivos, así que Diseño no se puede cambiar", { detail: "Ya tiene archivos, así que Diseño no se puede cambiar." });
  },
  quote(order, context) {
    const design = order.designer_id === context.actorId ? presentDesignerOrder(order, context) : null;
    if (design && !design.primary.disabled) return mine(design.primary, { short: design.notice });
    const title = STAGE_PLACES[ORDER_STATUS.IN_QUOTE];
    if (isPaidWaiting(order)) return off("Pagada", "", { title, short: "Pagada, falta pasarla a Producción", detail: "Ya está pagada. Falta pasarla a Producción." });
    const ruling = getRulingInvoice(context.invoice);
    return off("En Control de caja", "", { title, short: ruling ? getCollectingNotice(ruling) : getQuoteNotice(order), detail: "Al confirmar el pago pasa sola a Producción." });
  },
  production(order, context) {
    const { actorId } = context;
    const reason = getReturnReason(order);
    if (reason && order.designer_id === actorId) return getSectionStep(presentDesignerOrder(order, context));
    const own = getOwnFilesToDo(order, actorId);
    if (own.length) {
      return mine({ key: "produce", label: "Producir lo tuyo" }, {
        title: own.length === 1 ? "Te toca producir un archivo" : `Te toca producir ${own.length} archivos`,
        short: own.length === 1 ? "Te toca producir un archivo" : `Te toca producir ${own.length} archivos`,
      });
    }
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
    if (!isTheirs) return getTakeStep(order, context);
    const { title, detail } = getDeliverSummary(order, { debt: invoice });
    return off("Falta el pago", "Falta completar el pago", { title, detail, short: "Falta completar el pago" });
  },
  done: (order) => off("Entregada", "", { title: "Orden entregada", detail: getHandover(order) ? "" : describeHandover(order) }),
};

const OFF_LABELS = { sales: "Pendiente", design: "En Diseño", quote: "En Control de caja", production: "En Producción", delivery: "En Entrega" };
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
function getHolder(order, step, { actorId, names }) {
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
  if (stage === "production") {
    if (getOwnFiles(order, actorId).length && step.isMine) return { name: "La tienes tú", text: step.short, isMe: true, isPerson: true };
    return { name: "Producción", text: getStoppedWork(order)?.notice || (isOwnOfSemiAdmin(order, actorId) ? "Te avisamos cuando termine" : "La está trabajando") };
  }
  // Everybody in Control de caja shares one list.
  if (stage === "quote" && !step.isMine) return { name: "Control de caja", text: step.short || "La está confirmando" };
  const { area } = STAGE_OF[stage];
  const holderId = step.isMine && stage === "quote" ? order.designer_id : getHolderId(order);
  if (holderId === actorId) return { name: "La tienes tú", text: step.short || area, isMe: true, isPerson: true };
  const text = step.action.quiet ? "" : step.short;
  return holderId ? { name: names[holderId] || area, text: text || `${area} la tiene`, isPerson: true } : { name: "Por asignar", text: text || `Nadie de ${area} la ha tomado` };
}

/** The people of the order, for its card "Quién la tiene": [{ key, area, name, isMe, isNow, action }]. */
export function getHolders(order, { actorId, names }) {
  const now = getSemiAdminStage(order);
  const canChange = canChangeHolder(order);
  return Object.entries(getHolderIds(order))
    // An old order whose client brought the design did not go through Diseño. Control de caja is of all its people until one confirms it.
    .filter(([key, id]) => id || key === now || !((key === "design" && isExternalDesign(order)) || key === "quote"))
    .map(([key, id]) => {
      const isNow = key === now;
      const isMe = Boolean(id) && id === actorId;
      const change = isMe ? { key: "pass", label: "Pasarla" } : { key: "take", label: "Tomarla" };
      return { key, area: STAGE_OF[key].area, name: isMe ? "Tú" : id ? names[id] || STAGE_OF[key].area : key === "quote" ? SHARED : "", isMe, isNow, action: isNow && canChange ? change : null };
    });
}

/**
 * One order for its card. `context`: { actorId, names, invoice }: who looks, { [id]: name } and the invoice of the order, or null.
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
export const getSemiAdminActions = (order) => {
  const priority = getPriorityAction(order);
  return [
    ...(priority ? [priority] : []),
    ...(canCancelOrder(order) ? [{ key: "cancel", label: "Cancelar orden", icon: "cancel" }] : []),
  ];
};

function getSummary(view, context) {
  const { order, next, isMine, step } = view;
  const stopped = getStoppedSummary({ ...view, notice: next.action.reason }, {
    archived: order.is_archived || order.is_archived_admin,
    returnedBy: view.returned && isMine ? { section: step === "production" ? "Producción" : "Control de caja" } : null,
    reason: getReturnReason(order),
  });
  if (stopped) return stopped;
  const holderId = getHolderId(order);
  const eyebrow = isMine && holderId !== context.actorId && isOwnOfSemiAdmin(order, context.actorId) ? "Es tuya" : isMine ? "Te toca a ti" : STAGE_OF[step].title;
  const holder = context.names[holderId];
  return { eyebrow, title: next.title || (holderId ? `La tiene ${holder || STAGE_OF[step].area}` : `${STAGE_OF[step].area} no la ha tomado`), detail: next.detail || "" };
}

/**
 * What the page of an order shows around its content: the dark card, its facts and the buttons. The orders they have in Diseño use
 * the page of that section.
 */
export function getSemiAdminPage(view, context) {
  const { order, step, next } = view;
  const { actorId } = context;
  // What only waits has no button: the card already says where it is.
  const isWaiting = next.action.disabled && step !== "delivery";
  return {
    summary: getSummary(view, context),
    facts: step === "done" ? getHandoverFacts(order, { names: context.names }) : undefined,
    primary: isWaiting ? null : next.action,
    actions: [
      getLinkButton(order),
      { key: "edit", label: "Editar", description: "Editar", icon: "edit", disabled: !canPrepare(order, actorId) },
      ...getSemiAdminActions(order),
    ].filter((action) => !action.disabled),
  };
}
