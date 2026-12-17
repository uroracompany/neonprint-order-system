// Shared order card of the workbench (stage 1A of plan 20261216-seller-semiadmin-admin-modules). Same markup and classes
// the Designer page rendered inline. What differs per module comes in as slots: the header badges, the fields
// (WorkbenchCardField) and the footer actions (WorkbenchCardActions). Styles come from page-seller.css and
// page-designer.css, so cards look the same wherever they are used.
import { createElement } from "react";
import { Icons } from "../../utils/icons";
import { StatusBadge } from "../ui/Badge";
import "../../css-components/page-seller.css";
import "../../css-components/page-designer.css";

export default function OrderWorkbenchCard({
  order,
  onOpen,
  orderType = "normal",
  statusLabel,
  badges = null,
  fields = null,
  actions = null,
}) {
  const clientName = order?.client_name || "Sin cliente";
  return (
    <div
      className="ps-order-card"
      onClick={onOpen}
      data-order-type={orderType}
    >
      {/* Card header */}
      <div className="ps-order-card-header">
        <div className="ps-order-card-title-row">
          <div className="ps-order-card-header-item ps-order-card-client-item">
            <Icons.User className="ps-order-card-icon" aria-hidden="true" />
            <strong className="ps-order-card-client-name" title={clientName}>
              {clientName}
            </strong>
          </div>
          <div className="ps-order-card-header-item ps-order-card-status-item">
            <Icons.Clock className="ps-order-card-icon" aria-hidden="true" />
            <StatusBadge status={order?.status} className="acm-badge" bordered labelOverride={statusLabel} />
          </div>
        </div>
        <div className="ps-order-card-id-row">
          <div className="ps-order-card-id-main">
            <Icons.Hash className="ps-order-card-icon" aria-hidden="true" />
            <strong className="ps-order-card-id">Orden #{order?.id?.slice(0, 8).toUpperCase()}</strong>
          </div>
          <span className="ps-order-card-header-badges">
            {badges}
          </span>
        </div>
      </div>

      <div className="ps-order-card-fields">
        {fields}
      </div>

      <div className="ps-order-card-actions">
        {actions}
      </div>
    </div>
  );
}

export function WorkbenchCardField({ icon, label, children }) {
  return (
    <div className="ps-order-card-field">
      {createElement(icon, { className: "ps-order-card-icon", "aria-hidden": "true" })}
      <div className="ps-order-card-field-content">
        <span className="ps-order-card-field-label">{label}</span>
        {children}
      </div>
    </div>
  );
}

// "Ver orden" plus the module's icon buttons. `viewButtonProps` carries extra attributes for the view button, such as
// the Designer's data-designer-order-open used to restore focus.
export function WorkbenchCardActions({ onView, viewButtonProps = {}, children = null }) {
  return (
    <>
      <button className="card-action-btn view-text" {...viewButtonProps} onClick={(event) => { event.stopPropagation(); onView?.(event); }} title="Ver orden" aria-label="Ver orden">
        <span className="ps-order-card-view-label">Ver orden</span>
        <Icons.Eye aria-hidden="true" />
      </button>
      <div className="ps-order-card-action-buttons">
        {children}
      </div>
    </>
  );
}

export function WorkbenchCreateTile({ onCreate, title = "Crear orden", subtitle = "Agregar una orden de trabajo" }) {
  return (
    <button type="button" className="ps-order-create-tile" onClick={onCreate}>
      <span className="ps-order-create-tile__icon"><Icons.Plus /></span>
      <strong>{title}</strong>
      <span>{subtitle}</span>
    </button>
  );
}
