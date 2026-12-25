// The history of the order, as a row of the panel that unfolds.
import { useOrderEvents } from "../../../hooks/useOrderEvents";
import BoardNote from "../BoardNote";
import OrderEvents from "./OrderEvents";
import OrderMoment from "./OrderMoment";
import OrderPanelSection from "./OrderPanelSection";

export default function OrderPanelHistory({ orderId, returns }) {
  const { events, loading, error } = useOrderEvents(orderId, returns);
  let summary = events.length ? <OrderMoment after={events[0].title} at={events[0].at} /> : "Sin movimientos todavía";
  if (loading && !events.length) summary = "Cargando…";
  if (error) summary = "No se pudo cargar";

  return (
    <OrderPanelSection title="Historial" summary={summary}>
      {error && <BoardNote>{error}</BoardNote>}
      <OrderEvents events={events} />
    </OrderPanelSection>
  );
}
