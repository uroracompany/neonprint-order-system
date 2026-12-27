// One order of everybody: where it is, who has it and the one button it needs. `view`: presentSemiAdminOrder, or presentAdminOrder,
// that also says what is missing to collect.
import { PrimaryAction } from "../workbench/orderboard/OrderActions";
import OrderMarks from "../workbench/orderboard/OrderMarks";
import { DeliveryDate, PaymentPill, StageBar } from "../workbench/orderboard/OrderStatusParts";
import OrderHolder from "./OrderHolder";
import "../workbench/orderboard/OrderBoard.css";
import "./SemiAdmin.css";

export default function SemiAdminCard({ view, myName, badge = null, busy = false, onAction }) {
  const { order } = view;
  return (
    <article className="ob-card" data-stage={view.stage} data-item-id={view.id}>
      <button type="button" className="ob-card__open" onClick={() => onAction({ key: "view" }, order)}>
        <span className="ob-card__meta">
          <span className="ob-sr-only">Ver</span>{" "}
          <span className="ob-code">Orden {view.code}</span>
          <OrderMarks view={view} />
          {badge}
        </span>
        <span className="ob-card__client">{view.client}</span>
      </button>
      <div className="ob-card__line">
        <strong className={view.returned ? "is-returned" : undefined}>{view.title}</strong>
        <span>Entrega <DeliveryDate delivery={view.delivery} /></span>
      </div>
      <StageBar stage={view.stage} />
      <OrderHolder holder={view.holder} myName={myName} isBoxed>
        {view.paymentTag && <PaymentPill tone={view.paymentTag.tone}>{view.paymentTag.label}</PaymentPill>}
      </OrderHolder>
      <PrimaryAction action={view.primary} order={order} onAction={onAction} busy={busy} />
    </article>
  );
}
