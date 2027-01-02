// One invoice as a card; invoiceColumns.jsx has the ones of the table. `view`: presentInvoice.
import { useState } from "react";
import { OrderMenu, PrimaryAction } from "../workbench/orderboard/OrderActions";
import OrderMarks from "../workbench/orderboard/OrderMarks";
import "./invoices.css";

/** The button of an invoice: dark when there is something to do with it. */
export const InvoiceAction = ({ view, onAction, busy }) => (view.isNext
  ? <PrimaryAction action={view.primary} order={view.order} onAction={onAction} busy={busy} />
  : <button type="button" className="iv-see" disabled={busy} onClick={() => onAction(view.primary, view.order)}>{view.primary.label}</button>);

export default function InvoiceCard({ view, onAction, badge = null, busy = false }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <article className={`ob-card${menuOpen ? " is-menu-open" : ""}`} data-stage={view.stage} data-item-id={view.id}>
      <div className="ob-card__top">
        <button type="button" className="ob-card__open" onClick={() => onAction({ key: "view" }, view.order)}>
          <span className="ob-card__meta">
            <span className="ob-sr-only">Ver factura</span>{" "}
            <span className="ob-code">{view.code}</span> · {view.createdLabel}
            <OrderMarks view={view.marks} />
            {badge}
          </span>
          <span className="ob-card__client">{view.client}</span>
        </button>
        <OrderMenu items={view.menu} order={view.order} name={`la factura ${view.code}`} onAction={onAction} onOpenChange={setMenuOpen} />
      </div>
      <div className="iv-amount">
        <strong>{view.amount}</strong>
        <span className={`op-tag is-${view.status.tone}`}>{view.status.label}</span>
      </div>
      <p className="iv-how">{view.how}</p>
      <div className="ob-card__notice" data-tone={view.tone}><p title={view.notice}>{view.notice}</p></div>
      <InvoiceAction view={view} onAction={onAction} busy={busy} />
    </article>
  );
}
