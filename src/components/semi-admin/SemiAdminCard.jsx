// One order of a Semi-Administrador: where it is, who has it and the one button it needs. `view`: presentSemiAdminOrder.
import { PrimaryAction } from "../workbench/orderboard/OrderActions";
import { DeliveryDate, StageBar } from "../workbench/orderboard/OrderStatusParts";
import HolderAvatar from "./HolderAvatar";
import "../workbench/orderboard/OrderBoard.css";
import "./SemiAdmin.css";

export default function SemiAdminCard({ view, myName, badge = null, busy = false, onAction }) {
  const { order, holder } = view;
  return (
    <article className="ob-card" data-stage={view.stage} data-item-id={view.id}>
      <button type="button" className="ob-card__open" onClick={() => onAction({ key: "view" }, order)}>
        <span className="ob-card__meta">
          <span className="ob-sr-only">Ver</span>{" "}
          <span className="ob-code">Orden {view.code}</span>
          {view.urgent && <span className="ob-urgent">911</span>}
          {badge}
        </span>
        <span className="ob-card__client">{view.client}</span>
      </button>
      <div className="ob-card__line">
        <strong className={view.returned ? "is-returned" : undefined}>{view.title}</strong>
        <span>Entrega <DeliveryDate delivery={view.delivery} /></span>
      </div>
      <StageBar stage={view.stage} />
      <div className={`sa-holder${holder.isMe ? " is-me" : ""}`} title={holder.text}>
        <HolderAvatar name={holder.isPerson ? holder.name : ""} isMe={holder.isMe} myName={myName} />
        <p><b>{holder.name}</b><small>{holder.text}</small></p>
      </div>
      <PrimaryAction action={view.primary} order={order} onAction={onAction} busy={busy} />
    </article>
  );
}
