import { useEffect, useState } from "react";
import { listInvoiceSteps } from "../services/invoicesService";
import { describeAdminChange } from "../utils/adminOrderActions";
import { useOrderParticipation } from "./useOrderParticipation";

// The drawing of each kind of movement, by the words that the database writes. The first that matches wins.
const ICONS = [
  [/^factura.*(devuelta|anulada)|^producción devolvió/i, "back"],
  [/^factura.*autorizada|^nuevo pago|crédito$/i, "receipt"],
  [/^orden cancelada/i, "close"],
  [/^cambió la orden/i, "pencil"],
  [/^cre/i, "plus"],
  [/archivo/i, "file"],
  [/asignad/i, "user"],
  [/completada|entregada/i, "check"],
  [/envi/i, "next"],
];
const getIcon = (title) => ICONS.find(([words]) => words.test(title))?.[1] ?? "clock";

// "Archivo agregado: logo.pdf" brings the name of the file twice, and "Asignado al área: Corte" that of the area: each
// thing is said once.
function getTimelineEvent({ action, user_name: who, timestamp: at, metadata }) {
  if (metadata?.admin_action) return { ...describeAdminChange(metadata), who, at, icon: "pencil" };
  const { filename: file, production_area: area, reason } = metadata ?? {};
  const title = file ? action.split(": ")[0] : action;
  return { title, who, at, file, note: [area, reason].filter((text) => text && !title.includes(text)).join(" · "), icon: getIcon(title) };
}

// A change of Administración is written twice in the same instant, by the order and by what was done.
const getKey = ({ timestamp, action, user_id: userId, metadata }) => [timestamp, action, userId, metadata?.filename].join();
const listOnce = (timeline) => [...new Map(timeline.map((step) => [getKey(step), step])).values()];

const getEvents = (timeline, returns) => [
  ...listOnce(timeline).map(getTimelineEvent),
  ...returns.flatMap((item) => [
    { title: `Devuelta a ${item.recipient_name}`, who: item.cashier_name, at: item.returned_at, note: item.return_reason, icon: "back", returned: true },
    ...(item.responded_at ? [{ title: "Regresada a Control de caja", who: item.responded_by_name, at: item.responded_at, note: item.response_note, icon: "next" }] : []),
  ]),
].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));

const NOTHING = [];
/** The steps of its invoices, read again each time the rest of the history is. Without them the history is shown as always. */
function useInvoiceSteps(orderId, history) {
  const [state, setState] = useState({ orderId: null, steps: NOTHING });
  useEffect(() => {
    if (!orderId || !history) return undefined;
    let current = true;
    listInvoiceSteps(orderId).then(({ data, error }) => {
      if (current && !error) setState({ orderId, steps: Array.isArray(data) ? data : NOTHING });
    });
    return () => { current = false; };
  }, [history, orderId]);
  return state.orderId === orderId ? state.steps : NOTHING;
}

// Everything that happened to an order, latest first: who took part in each step and the returns of Control de caja.
export function useOrderEvents(orderId, returns = []) {
  const { timeline, loading, error } = useOrderParticipation(orderId);
  const steps = useInvoiceSteps(orderId, loading ? null : timeline);
  // Who authorises an invoice becomes the responsible of Control de caja in the same instant: it is told once.
  const told = new Set(steps.map((step) => step.timestamp));
  const history = timeline.filter((step) => step.role !== "quote" || !told.has(step.timestamp));
  return { events: getEvents([...history, ...steps], returns), loading, error };
}
