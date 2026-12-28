// Orders as one joined table. `columns` picks and sorts the columns of each screen; every column says its width on a
// wide, medium and narrow board (null hides it there). On phones each row becomes a compact block. A list that is not of
// orders brings its own columns, as in COLUMNS. With `groups`, [{ key, name, stage, views }], the rows go under a band for each
// one, where each column draws its `renderGroup(group)`.
import { getAvatarInitials } from "../../../utils/avatar-initials";
import { OrderMenu, PrimaryAction, QuickActions } from "./OrderActions";
import OrderMarks from "./OrderMarks";
import { DeliveryDate, OrderNotice, PaymentPill, StageBar, StatusPill } from "./OrderStatusParts";
import "./OrderBoard.css";

const COLUMNS = {
  client: {
    label: "Cliente",
    widths: ["minmax(200px, 1.2fr)", "minmax(190px, 1.2fr)", "minmax(170px, 1.2fr)"],
    render: ({ view, badge, onAction }) => (
      <button type="button" className="ob-row__open" onClick={() => onAction({ key: "view" }, view.order)}>
        <span className="ob-sr-only">Ver orden de</span>{" "}
        <span className="ob-avatar" data-tone={view.tone} aria-hidden="true">{getAvatarInitials(view.client)}</span>
        <span className="ob-row__client">
          <strong>{view.client}</strong>
          <span className="ob-row__meta">
            <span><span className="ob-code">{view.code}</span> · {view.createdLabel}</span>
            <OrderMarks view={view} />
            {badge}
          </span>
        </span>
      </button>
    ),
  },
  stage: {
    label: "Etapa",
    widths: ["minmax(164px, 0.5fr)", "150px", "130px"],
    render: ({ view }) => (
      <>
        <strong className={`ob-row__stage${view.returned ? " is-returned" : ""}`}>{view.title}</strong>
        <StageBar stage={view.stage} />
      </>
    ),
  },
  next: {
    label: "Siguiente paso",
    widths: ["minmax(210px, 1fr)", "minmax(200px, 1fr)", "minmax(180px, 1fr)"],
    render: ({ view, onAction, busy }) => (view.rowAction
      ? <PrimaryAction action={view.rowAction} order={view.order} onAction={onAction} busy={busy} />
      : <OrderNotice tone={view.tone}>{view.notice}</OrderNotice>),
  },
  payment: {
    label: "Pago",
    widths: ["minmax(104px, 0.3fr)", "104px", null],
    render: ({ view }) => <PaymentPill tone={view.payment.tone}>{view.payment.label}</PaymentPill>,
  },
  files: {
    label: "Archivos",
    widths: ["minmax(124px, 0.4fr)", "124px", null],
    render: ({ view }) => <StatusPill tone={view.files.tone}>{view.files.label}</StatusPill>,
  },
  delivery: {
    label: "Entrega",
    widths: ["minmax(92px, 0.3fr)", "92px", "88px"],
    render: ({ view }) => <><span className="ob-row__label">Entrega: </span><DeliveryDate delivery={view.delivery} /></>,
  },
  actions: {
    label: "Acciones",
    labelHidden: true,
    widths: ["264px", "44px", "44px"],
    render: ({ view, onAction }) => (
      <>
        <QuickActions actions={view.quick} order={view.order} code={view.code} onAction={onAction} />
        <OrderMenu items={view.menu} quick={view.quick} order={view.order} code={view.code} onAction={onAction} />
      </>
    ),
  },
};

const ORDER_TABLE_COLUMNS = ["client", "stage", "next", "payment", "delivery", "actions"];

const getTemplates = (columns) => Object.fromEntries(["wide", "medium", "narrow"].map((size, index) => (
  [`--ob-columns-${size}`, columns.map(({ widths }) => widths[index]).filter(Boolean).join(" ")]
)));

export default function OrderTable({ views = [], groups = [], columns: shown = ORDER_TABLE_COLUMNS, label = "Órdenes", onAction, getBadge, busy = false, firstRow = null, skeletonRows = 0, footer = null }) {
  const columns = shown.map((column) => (typeof column === "string" ? { key: column, ...COLUMNS[column] } : column));
  const drawRow = (view) => (
    <div key={view.id} role="row" className={`ob-row${view.returned ? " is-returned" : ""}`} data-stage={view.stage} data-item-id={view.id}>
      {columns.map(({ key, render }) => (
        <div
          key={key}
          role="cell"
          className={`ob-cell--${key}${key === "next" && !view.rowAction ? " is-notice" : ""}${key === "delivery" && view.delivery?.late ? " is-late" : ""}`}
        >
          {render({ view, onAction, busy, badge: getBadge?.(view.order) })}
        </div>
      ))}
    </div>
  );
  return (
    <div className="ob-table" style={getTemplates(columns)}>
      <div role="table" aria-label={label} aria-busy={skeletonRows > 0}>
        <div className="ob-table__head" role="row">
          {columns.map(({ key, label: title, labelHidden }) => (
            <span key={key} role="columnheader" className={`ob-cell--${key}`}>
              {labelHidden ? <span className="ob-sr-only">{title}</span> : title}
            </span>
          ))}
        </div>
        {firstRow && <div role="row"><div role="cell" aria-colspan={columns.length}>{firstRow}</div></div>}
        {views.map(drawRow)}
        {groups.map((group) => (
          <div key={group.key} role="rowgroup" aria-label={group.name} data-stage={group.stage}>
            <div role="row" className="ob-band">
              {columns.map(({ key, renderGroup }) => <div key={key} role="cell" className={`ob-cell--${key}`}>{renderGroup?.(group)}</div>)}
            </div>
            {group.views.map(drawRow)}
          </div>
        ))}
        {Array.from({ length: skeletonRows }, (_, index) => (
          <div key={`skeleton-${index}`} className="ob-row ob-row--skeleton" aria-hidden="true">
            {columns.map(({ key }) => <div key={key} className={`ob-cell--${key}`}><span className="ob-skeleton" /></div>)}
          </div>
        ))}
      </div>
      {footer}
    </div>
  );
}
