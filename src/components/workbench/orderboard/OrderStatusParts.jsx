// Small pieces that say where an order is. Colours come from `data-stage` and `data-tone` (tokens.css).
import { ORDER_STAGES } from "../../../utils/orderStage";
import "./OrderBoard.css";

export function StageBar({ stage }) {
  const reached = ORDER_STAGES.indexOf(stage);
  return (
    <span className="ob-stage-bar" aria-hidden="true">
      {ORDER_STAGES.map((item, index) => <i key={item} data-stage={index <= reached ? item : undefined} />)}
    </span>
  );
}

export function OrderNotice({ tone, children }) {
  return <span className="ob-notice" data-tone={tone} title={children}>{children}</span>;
}

const PAYMENT_TONES = { partial: "info", paid: "delivery", credit: "design" };

export function PaymentPill({ tone, children }) {
  return <span className="ob-payment" data-tone={PAYMENT_TONES[tone] || "cancelled"}>{children}</span>;
}

export function DeliveryDate({ delivery }) {
  return (
    <span className={`ob-delivery${delivery.late ? " is-late" : ""}`} title={delivery.late ? "Entrega atrasada" : undefined}>
      {delivery.label}
      {delivery.late && <span className="ob-sr-only"> (atrasada)</span>}
    </span>
  );
}
