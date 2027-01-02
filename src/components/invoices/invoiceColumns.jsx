// The columns of the table of invoices (OrderTable). Each row is a presentInvoice.
import { getAvatarInitials } from "../../utils/avatar-initials";
import { OrderMenu } from "../workbench/orderboard/OrderActions";
import OrderMarks from "../workbench/orderboard/OrderMarks";
import { OrderNotice } from "../workbench/orderboard/OrderStatusParts";
import { InvoiceAction } from "./InvoiceCard";

export const INVOICE_COLUMNS = [
  {
    key: "client",
    label: "Cliente",
    widths: ["minmax(210px, 1.1fr)", "minmax(200px, 1.1fr)", "minmax(180px, 1.1fr)"],
    render: ({ view, badge, onAction }) => (
      <button type="button" className="ob-row__open" onClick={() => onAction({ key: "view" }, view.order)}>
        <span className="ob-sr-only">Ver factura de</span>{" "}
        <span className="ob-avatar" data-tone={view.tone} aria-hidden="true">{getAvatarInitials(view.client)}</span>
        <span className="ob-row__client">
          <strong>{view.client}</strong>
          <span className="ob-row__meta"><span><span className="ob-code">{view.code}</span> · {view.createdLabel}</span><OrderMarks view={view.marks} />{badge}</span>
        </span>
      </button>
    ),
  },
  {
    key: "amount",
    label: "Monto",
    widths: ["minmax(190px, 0.7fr)", "180px", "150px"],
    render: ({ view }) => <span className="iv-row"><strong>{view.amount}</strong><small>{view.how}</small></span>,
  },
  {
    key: "status",
    label: "Estado",
    widths: ["148px", "148px", "148px"],
    render: ({ view }) => <span className={`op-tag is-${view.status.tone}`}>{view.status.short}</span>,
  },
  {
    key: "notice",
    label: "Orden",
    widths: ["minmax(220px, 1fr)", "minmax(170px, 0.9fr)", null],
    render: ({ view }) => <OrderNotice tone={view.tone}>{view.notice}</OrderNotice>,
  },
  {
    key: "actions",
    label: "Acciones",
    labelHidden: true,
    widths: ["236px", "214px", "204px"],
    render: ({ view, onAction, busy }) => (
      <>
        <InvoiceAction view={view} onAction={onAction} busy={busy} />
        <OrderMenu items={view.menu} order={view.order} name={`la factura ${view.code}`} onAction={onAction} />
      </>
    ),
  },
];
