// The columns of the table of clients that owe something (OrderTable). Each row is a presentCreditClient.
import { getAvatarInitials } from "../../utils/avatar-initials";
import { OrderMenu, PrimaryAction, QuickActions } from "../workbench/orderboard/OrderActions";
import { StatusPill } from "../workbench/orderboard/OrderStatusParts";
import { CreditAge } from "./CreditClientCard";

export const CREDIT_COLUMNS = [
  {
    key: "client",
    label: "Cliente",
    widths: ["minmax(200px, 1.2fr)", "minmax(190px, 1.2fr)", "minmax(170px, 1.2fr)"],
    render: ({ view, onAction }) => (
      <button type="button" className="ob-row__open" onClick={() => onAction(view.primary, view.order)}>
        <span className="ob-sr-only">Ver facturas de</span>{" "}
        <span className="ob-avatar" data-tone={view.notice.tone} aria-hidden="true">{getAvatarInitials(view.client)}</span>
        <span className="ob-row__client">
          <strong>{view.client}</strong>
          <span className="ob-row__meta"><span>{view.phone || "Sin teléfono"}</span></span>
        </span>
      </button>
    ),
  },
  {
    key: "stage",
    label: "Por cobrar",
    widths: ["minmax(190px, 0.8fr)", "180px", "170px"],
    render: ({ view }) => <span className="cr-row"><strong>{view.debt || view.title}</strong><CreditAge view={view} /></span>,
  },
  {
    key: "reminder",
    label: "Recordatorio",
    widths: ["minmax(200px, 0.8fr)", "minmax(180px, 0.8fr)", null],
    render: ({ view }) => <StatusPill tone={view.notice.tone}>{view.notice.text}</StatusPill>,
  },
  {
    key: "next",
    label: "Facturas",
    labelHidden: true,
    widths: ["150px", "150px", "150px"],
    render: ({ view, onAction, busy }) => <PrimaryAction action={view.primary} order={view.order} onAction={onAction} busy={busy} />,
  },
  {
    key: "actions",
    label: "Acciones",
    labelHidden: true,
    widths: ["290px", "44px", "44px"],
    render: ({ view, onAction }) => (
      <>
        <QuickActions actions={view.quick} order={view.order} name={view.client} onAction={onAction} />
        <OrderMenu items={view.menu} quick={view.quick} order={view.order} name={view.client} onAction={onAction} />
      </>
    ),
  },
];
