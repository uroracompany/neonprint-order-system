// Everything that happened to an order, latest first: who took part in each step and Caja's returns.
import { useOrderParticipation } from "../../hooks/useOrderParticipation";
import { formatMoment } from "../../utils/orderStage";
import OrderPanelSection from "./OrderPanelSection";

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);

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

export default function OrderPanelHistory({ orderId, returns = [] }) {
  const { timeline, loading, error } = useOrderParticipation(orderId);
  const events = getEvents(timeline, returns);
  let summary = events.length ? `${events[0].title} · ${upperFirst(formatMoment(events[0].at))}` : "Sin movimientos todavía";
  if (loading && !events.length) summary = "Cargando…";
  if (error) summary = "No se pudo cargar";

  return (
    <OrderPanelSection title="Historial" summary={summary}>
      {error && <p className="sw-note" data-tone="returned" role="alert">{error}</p>}
      <ol className="sp-events">
        {events.map((event, index) => (
          <li key={`${event.at}-${index}`}>
            <span>{event.title}{event.note && <small>{event.note}</small>}</span>
            <small>{[event.who, upperFirst(formatMoment(event.at))].filter(Boolean).join(" · ")}</small>
          </li>
        ))}
      </ol>
    </OrderPanelSection>
  );
}
