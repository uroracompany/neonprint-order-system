// The history of the order, open, as the last card of the page.
import { useOrderEvents } from "../../../hooks/useOrderEvents";
import BoardNote from "../BoardNote";
import OrderEvents from "../orderpanel/OrderEvents";
import OrderPageCard from "./OrderPageCard";

export default function OrderHistoryCard({ orderId, returns }) {
  const { events, loading, error } = useOrderEvents(orderId, returns);
  return (
    <OrderPageCard title="Historial" className="op-history">
      {error && <BoardNote>{error}</BoardNote>}
      {!events.length && !error && <p className="bw-muted">{loading ? "Cargando…" : "Sin movimientos todavía."}</p>}
      <OrderEvents events={events} />
    </OrderPageCard>
  );
}
