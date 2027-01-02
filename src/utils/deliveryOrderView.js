// One order as Entrega shows it: words, tones and which buttons work. The components only draw this, and the page runs the
// action whose key they return.
import { ORDER_STATUS, getPrintType, getProductionAreaLabel, isPaymentCredit, isPaymentDeliveryEligible, normalizeOrderStatus } from "./constants";
import { buildClientWhatsAppUrl } from "./clientWhatsApp";
import { getDeliverAction, getDeliverSummary, getHandover, getHandoverFacts } from "./handover";
import { getLinkReason, getStoppedSummary, presentOrder } from "./orderPresentation";
import { getOrderCode, getOrderStepLabel } from "./orderStage";
import { STEP, getFileName, getFileStep } from "./productionWork";
import { formatMoney } from "./money";
import { getNow } from "./serverTime";

/**
 * Where an order is for Entrega. READY and UNPAID are waiting for their client; FIX went back to Producción; OTHER was handed
 * over by somebody else and Entrega has not said Enterado; DONE is over.
 */
export const DELIVERY_STEP = { READY: "ready", UNPAID: "unpaid", FIX: "fix", OTHER: "other", DONE: "done" };
const { READY, UNPAID, FIX, OTHER, DONE } = DELIVERY_STEP;

export function getDeliveryStep(order) {
  const status = normalizeOrderStatus(order.status);
  if (status === ORDER_STATUS.IN_COMPLETED) return isPaymentDeliveryEligible(order.payment_status) ? READY : UNPAID;
  if (status === ORDER_STATUS.IN_PRODUCTION || status === ORDER_STATUS.IN_TERMINATION) return FIX;
  if (status !== ORDER_STATUS.IN_DELIVERED) return null;
  const handover = getHandover(order);
  return handover && handover.byId !== order.delivery_id && !handover.seen ? OTHER : DONE;
}

/** The pictures of what is handed over: [{ id, name, place, file, isReady }]. `isReady`: Producción finished it. */
export const getHandoverFiles = (order) => (order.order_production_files || [])
  .slice()
  .sort((one, other) => String(one.created_at).localeCompare(String(other.created_at)))
  .map((file) => ({
    id: file.id,
    file,
    name: getFileName(file),
    place: getPrintType(file.print_type)?.label || getProductionAreaLabel(file.production_area_code),
    isReady: getFileStep(file) === STEP.DONE,
  }));

export const countWorks = (count) => `${count} ${count === 1 ? "trabajo" : "trabajos"}`;

// The message to the client starts written.
function getNoticeAction(order) {
  const text = `Hola, le escribimos de Neon Print. Su orden ${getOrderCode(order)} ya está lista.`;
  const href = buildClientWhatsAppUrl(order.client_contact, text);
  return href ? { key: "notify", label: "Avisar", description: "Avisar por WhatsApp", icon: "whatsapp", href } : null;
}

function getPrimaryAction(order, step) {
  if (step === OTHER) return { key: "acknowledge", label: "Enterado" };
  if (step === DONE) return { key: "view", label: "Ver la entrega", quiet: true };
  if (step === FIX) return { key: null, label: "En Producción", disabled: true, reason: "Producción la está corrigiendo" };
  const action = getDeliverAction(order);
  return step === UNPAID ? { ...action, label: "Falta el pago" } : action;
}

/** `correction`: what Entrega sent back and is still in Producción, { files: [{ name, reason }] }. `debt`: what it still owes, { code, balance }. */
export function presentDeliveryOrder(order, { correction = null, debt = null, now = getNow() } = {}) {
  const step = getDeliveryStep(order);
  const files = getHandoverFiles(order);
  const handover = getHandover(order, now);
  const primary = getPrimaryAction(order, step);
  const notify = step === READY ? getNoticeAction(order) : null;
  const base = presentOrder(order, { now });
  const today = base.delivery.label === "hoy";
  const reasons = [...new Set((correction?.files || []).map((file) => file.reason))].join(". ");
  const notice = {
    [READY]: "Lista para entregar",
    [UNPAID]: debt ? `Falta pagar ${formatMoney(debt.balance)}` : "Falta completar el pago",
    [FIX]: reasons || "La está corrigiendo Producción",
    [OTHER]: handover && `Ya la entregó ${handover.who}`,
    [DONE]: handover ? `La entregó ${handover.who}` : "Entregada al cliente",
  }[step];
  return {
    ...base,
    step,
    files,
    works: files.length ? `${countWorks(files.length)}: ${files.map((file) => file.name).join(", ")}` : order.description || "",
    handover,
    correction: reasons,
    // Those of the correction, by name: "Stickers redondos".
    repeated: (correction?.files || []).map((file) => file.name).join(", "),
    debt,
    notice,
    isToday: today,
    tone: step === UNPAID ? "returned" : base.tone,
    primary,
    rowAction: step === READY ? primary : null,
    quick: [notify || (step === OTHER ? { ...primary, description: "Marcar que te enteraste", icon: "check" } : { key: "view", label: "Ver orden", description: "Ver la orden", icon: "eye" })],
    menu: [
      { key: "view", label: "Ver detalle", icon: "eye" },
      ...(getLinkReason(order) ? [] : [{ key: "copy_link", label: "Copiar enlace", icon: "link" }]),
      ...(step === READY || step === UNPAID ? [{ key: "return", label: "Devolver a Producción", icon: "back" }] : []),
    ],
  };
}

function getSummary(view) {
  const { order, step } = view;
  const eyebrow = getOrderStepLabel(order);
  if (step === OTHER) return { eyebrow: "Ya la entregaron", title: "Orden entregada", detail: "" };
  if (step === DONE) return { eyebrow, title: "Orden entregada", detail: "" };
  const stopped = getStoppedSummary(view);
  if (stopped) return stopped;
  if (step === FIX) return { eyebrow: "En Producción", title: "La están corrigiendo", detail: [view.repeated, view.correction].filter(Boolean).join(": ") };
  return getDeliverSummary(order, { debt: view.debt });
}

/** What the page of an order of Entrega shows around its content: the dark card, its facts and the buttons. `names`: { [profileId]: name }. `isAdmin`: Administración has the role of Entrega. */
export function getDeliveryPage(view, names, { isAdmin = false } = {}) {
  const { order, step, delivery, handover } = view;
  const isWaiting = step === READY || step === UNPAID;
  const isOver = step === OTHER || step === DONE;
  const plain = (key, label) => ({ key, label, icon: "back", plain: true });
  // Administración collects it with the role of Control de caja, without waiting for anybody.
  const isToCollect = isAdmin && step === UNPAID;
  return {
    summary: { ...getSummary(view), ...(isToCollect ? { detail: "Cóbralo con el rol de Control de caja y podrás entregarla." } : {}) },
    checks: isWaiting ? [
      { key: "work", label: "Producción", done: true, state: "Terminó" },
      { key: "payment", label: isPaymentCredit(order.payment_status) ? "Crédito" : "Pago", done: step === READY, state: step === READY ? "Listo" : "Falta" },
    ] : [],
    facts: isOver ? getHandoverFacts(order, { names }) : [{ label: "Entrega", value: delivery.longLabel, late: delivery.late }],
    primary: isToCollect ? { key: "collect", label: "Cobrar lo que falta" } : isWaiting ? { ...view.primary, label: "Entregar" } : step === OTHER && !isAdmin ? view.primary : null,
    actions: [
      ...(isWaiting ? [plain("return", "Devolver a Producción")] : []),
      // Only what Entrega wrote itself, whoever took it.
      ...((isAdmin && isOver) || (step === DONE && (!handover || handover.byId === order.delivery_id)) ? [plain("undo", "Deshacer la entrega")] : []),
    ],
  };
}
