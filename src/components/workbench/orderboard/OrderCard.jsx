// One order as a card. `view` is what the module's presenter returns (Diseño: utils/designerOrderView.js); `badge` is an
// optional label beside the order number.
import { useState } from "react";
import { OrderMenu, PrimaryAction, QuickActions } from "./OrderActions";
import OrderMarks from "./OrderMarks";
import { DeliveryDate, OrderNotice, PaymentPill, StageBar } from "./OrderStatusParts";
import "./OrderBoard.css";

export default function OrderCard({ view, onAction, badge = null, busy = false }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { order, code } = view;
  return (
    <article className={`ob-card${menuOpen ? " is-menu-open" : ""}`} data-stage={view.stage} data-item-id={view.id}>
      <div className="ob-card__top">
        <button type="button" className="ob-card__open" onClick={() => onAction({ key: "view" }, order)}>
          <span className="ob-card__meta">
            <span className="ob-sr-only">Ver</span>{" "}
            <span className="ob-code">Orden {code}</span> · {view.createdLabel}
            <OrderMarks view={view} />
            {badge}
          </span>
          <span className="ob-card__client">{view.client}</span>
        </button>
        <OrderMenu items={view.menu} order={order} code={code} onAction={onAction} onOpenChange={setMenuOpen} />
      </div>
      <div className="ob-card__line">
        <strong className={view.returned ? "is-returned" : undefined}>{view.title}</strong>
        <span>Entrega <DeliveryDate delivery={view.delivery} /></span>
      </div>
      <StageBar stage={view.stage} />
      <div className="ob-card__notice" data-tone={view.tone}>
        <p title={view.notice}>{view.notice}</p>
        {view.showPaymentOnCard && <PaymentPill tone={view.payment.tone}>{view.payment.longLabel}</PaymentPill>}
      </div>
      <PrimaryAction action={view.primary} order={order} onAction={onAction} busy={busy} />
      <QuickActions actions={view.quick} order={order} code={code} onAction={onAction} />
    </article>
  );
}
