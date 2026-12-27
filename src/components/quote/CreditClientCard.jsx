// A client that owes something, as a card; creditColumns.jsx has the ones of the table. `view`: presentCreditClient.
import { useState } from "react";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { OrderMenu, PrimaryAction, QuickActions } from "../workbench/orderboard/OrderActions";
import "../credits/credits.css";

export const CreditAge = ({ view }) => view.age && <span className={`cr-age${view.isOld ? " is-old" : ""}`}>{view.age}</span>;

export default function CreditClientCard({ view, onAction, busy = false }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <article className={`ob-card cr-card${menuOpen ? " is-menu-open" : ""}`} data-stage={view.stage} data-item-id={view.id}>
      <div className="ob-card__top">
        <button type="button" className="ob-card__open" onClick={() => onAction(view.primary, view.order)}>
          <span className="ob-card__meta"><span className="ob-sr-only">Ver facturas de</span> {view.phone || "Sin teléfono"}</span>
          <span className="ob-card__client">{view.client}</span>
        </button>
        <OrderMenu items={view.menu} order={view.order} name={view.client} onAction={onAction} onOpenChange={setMenuOpen} />
      </div>
      <div className="ob-card__line"><strong>{view.title}</strong>{view.debt && <span>{view.debt}</span>}</div>
      <div className="ob-card__line"><CreditAge view={view} /></div>
      <div className="ob-card__notice" data-tone={view.notice.tone}>
        <p title={view.notice.text}>{view.notice.text}</p>
        <BoardIcon name="clock" />
      </div>
      <PrimaryAction action={view.primary} order={view.order} onAction={onAction} busy={busy} />
      <QuickActions actions={view.quick} order={view.order} name={view.client} onAction={onAction} />
    </article>
  );
}
