// "Quién la tiene": the person of each stage of the order. The stage it is in can be taken, or passed to somebody else.
// `holders`: getHolders. `myName`: whose initials go beside "Tú".
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import HolderAvatar from "./HolderAvatar";
import "./SemiAdmin.css";

export default function HoldersCard({ holders, myName, busy = false, onAction }) {
  return (
    <OrderPageCard title="Quién la tiene">
      <ul className="sa-people">
        {holders.map((holder) => (
          <li key={holder.key} className={holder.isNow ? "is-now" : undefined}>
            <HolderAvatar name={holder.name} isMe={holder.isMe} myName={myName} />
            <p>
              <small>{holder.area}{holder.isNow && holder.name ? ", la tiene ahora" : ""}</small>
              <b>{holder.name || "Por asignar"}</b>
            </p>
            {holder.action && <button type="button" className="op-link" disabled={busy} onClick={() => onAction(holder.action)}>{holder.action.label}</button>}
          </li>
        ))}
      </ul>
    </OrderPageCard>
  );
}
