// The history of the order, as the last card of the page: the latest movements, and all of them with its button. What
// happened after the delivery date is in red.
import { useState } from "react";
import { useOrderEvents } from "../../../hooks/useOrderEvents";
import { isAfterDelivery } from "../../../utils/orderStage";
import BoardNote from "../BoardNote";
import OrderEmpty from "./OrderEmpty";
import OrderEvents from "./OrderEvents";
import OrderPageCard from "./OrderPageCard";

const LATEST = 5;

export default function OrderHistoryCard({ order, returns }) {
  const { events, loading, error } = useOrderEvents(order.id, returns);
  const [all, setAll] = useState(false);
  // One more is shown instead of a button for it
  const isLong = events.length > LATEST + 1;
  const isBlank = !events.length && !error;
  return (
    <OrderPageCard title="Historial" className="op-history" aside={events.length > 0 && <small>{events.length === 1 ? "1 movimiento" : `${events.length} movimientos`}</small>}>
      {error && <BoardNote>{error}</BoardNote>}
      {isBlank && loading && <div className="op-blank" role="status" aria-label="Cargando el historial"><i className="ob-skeleton" /><i className="ob-skeleton" /></div>}
      {isBlank && !loading && <OrderEmpty icon="clock" title="Sin movimientos todavía" hint="Aquí verás cada paso de la orden." wide />}
      {events.length > 0 && <OrderEvents events={isLong && !all ? events.slice(0, LATEST) : events} isLate={(at) => isAfterDelivery(order, at)} />}
      {isLong && (
        <button type="button" className="op-button op-foot" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? `Ver solo los últimos ${LATEST}` : `Ver los ${events.length} movimientos`}
        </button>
      )}
    </OrderPageCard>
  );
}
