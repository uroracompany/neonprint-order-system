import { useOrderParticipation } from "./useOrderParticipation";

const getEvents = (timeline, returns) => [
  ...timeline.map((entry) => ({
    title: entry.action,
    who: entry.user_name,
    at: entry.timestamp,
    note: [entry.metadata?.production_area, entry.metadata?.filename, entry.metadata?.reason].filter(Boolean).join(" · "),
  })),
  ...returns.flatMap((item) => [
    { title: `Devuelta a ${item.recipient_name}`, who: item.cashier_name, at: item.returned_at, note: item.return_reason },
    ...(item.responded_at ? [{ title: "Regresada a Caja", who: item.responded_by_name, at: item.responded_at, note: item.response_note }] : []),
  ]),
].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));

// Everything that happened to an order, latest first: who took part in each step and Caja's returns.
export function useOrderEvents(orderId, returns = []) {
  const { timeline, loading, error } = useOrderParticipation(orderId);
  return { events: getEvents(timeline, returns), loading, error };
}
