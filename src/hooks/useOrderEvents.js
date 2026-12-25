import { useOrderParticipation } from "./useOrderParticipation";

// The drawing of each kind of movement, by the words that the database writes. The first that matches wins.
const ICONS = [
  [/^cre/i, "plus"],
  [/archivo/i, "file"],
  [/asignad/i, "user"],
  [/completada|entregada/i, "check"],
  [/envi/i, "next"],
  [/admin/i, "pencil"],
];
const getIcon = (title) => ICONS.find(([words]) => words.test(title))?.[1] ?? "clock";

// "Archivo agregado: logo.pdf" brings the name of the file twice, and "Asignado al área: Corte" that of the area: each
// thing is said once.
function getTimelineEvent({ action, user_name: who, timestamp: at, metadata }) {
  const { filename: file, production_area: area, reason } = metadata ?? {};
  const title = file ? action.split(": ")[0] : action;
  return { title, who, at, file, note: [area, reason].filter((text) => text && !title.includes(text)).join(" · "), icon: getIcon(title) };
}

const getEvents = (timeline, returns) => [
  ...timeline.map(getTimelineEvent),
  ...returns.flatMap((item) => [
    { title: `Devuelta a ${item.recipient_name}`, who: item.cashier_name, at: item.returned_at, note: item.return_reason, icon: "back", returned: true },
    ...(item.responded_at ? [{ title: "Regresada a Caja", who: item.responded_by_name, at: item.responded_at, note: item.response_note, icon: "next" }] : []),
  ]),
].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));

// Everything that happened to an order, latest first: who took part in each step and Caja's returns.
export function useOrderEvents(orderId, returns = []) {
  const { timeline, loading, error } = useOrderParticipation(orderId);
  return { events: getEvents(timeline, returns), loading, error };
}
