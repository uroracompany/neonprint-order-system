// The history of the order, open, as the last card of the page. What happened after the delivery date is in red.
import { useOrderEvents } from "../../../hooks/useOrderEvents";
import { isAfterDelivery } from "../../../utils/orderStage";
import BoardNote from "../BoardNote";
import OrderEvents from "../orderpanel/OrderEvents";
import OrderPageCard from "./OrderPageCard";

export default function OrderHistoryCard({ order, returns }) {
  const { events, loading, error } = useOrderEvents(order.id, returns);
  return (
    <OrderPageCard title="Historial" className="op-history">
      {error && <BoardNote>{error}</BoardNote>}
      {!events.length && !error && <p className="bw-muted">{loading ? "Cargando…" : "Sin movimientos todavía."}</p>}
      <OrderEvents events={events} isLate={(at) => isAfterDelivery(order, at)} />
    </OrderPageCard>
  );
}
