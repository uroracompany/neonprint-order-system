// Base card of the workbench (ADR 0008, stage 4 of plan 20261221-caja-reusable-components): the anatomy every card
// shares (title and status, an id line with badges, fields, optional notices and a footer with actions). Order cards
// (OrderWorkbenchCard) and the Créditos client card build on it; each section only fills the slots. Styles come from
// page-seller.css and page-designer.css, so cards look the same wherever they are used.
//
// `section` adapts the slot pieces while the page stylesheets still differ: "pd" (Diseño/Ventas, default) puts the
// field icon beside its content and wraps the view label; "pq" (Caja) puts the icon in the field heading and keeps the
// view label as plain text. Stage 7 of the plan unifies the styles.
import { createElement } from "react";
import { Icons } from "../../utils/icons";
import "../../css-components/page-seller.css";
import "../../css-components/page-designer.css";

export default function WorkbenchCard({
  as = "article",
  className = "",
  onClick,
  orderType,
  title,
  status = null,
  idLabel,
  badges = null,
  fields = null,
  notices = null,
  actions = null,
  actionsClassName = "",
}) {
  const Tag = as;
  return (
    <Tag
      className={className ? `ps-order-card ${className}` : "ps-order-card"}
      onClick={onClick}
      data-order-type={orderType}
    >
      {/* Card header */}
      <div className="ps-order-card-header">
        <div className="ps-order-card-title-row">
          <div className="ps-order-card-header-item ps-order-card-client-item">
            <Icons.User className="ps-order-card-icon" aria-hidden="true" />
            <strong className="ps-order-card-client-name" title={title}>
              {title}
            </strong>
          </div>
          <div className="ps-order-card-header-item ps-order-card-status-item">
            {status}
          </div>
        </div>
        <div className="ps-order-card-id-row">
          <div className="ps-order-card-id-main">
            <Icons.Hash className="ps-order-card-icon" aria-hidden="true" />
            <strong className="ps-order-card-id">{idLabel}</strong>
          </div>
          <span className="ps-order-card-header-badges">
            {badges}
          </span>
        </div>
      </div>

      <div className="ps-order-card-fields">
        {fields}
      </div>

      {notices}

      <div className={actionsClassName ? `ps-order-card-actions ${actionsClassName}` : "ps-order-card-actions"}>
        {actions}
      </div>
    </Tag>
  );
}

export function WorkbenchCardField({ icon, label, section = "pd", children }) {
  const fieldIcon = createElement(icon, { className: "ps-order-card-icon", "aria-hidden": "true" });
  if (section === "pq") {
    return (
      <div className="ps-order-card-field">
        <div className="ps-order-card-field-content">
          <span className="ps-order-card-field-heading">
            {fieldIcon}
            <span className="ps-order-card-field-label">{label}</span>
          </span>
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className="ps-order-card-field">
      {fieldIcon}
      <div className="ps-order-card-field-content">
        <span className="ps-order-card-field-label">{label}</span>
        {children}
      </div>
    </div>
  );
}

// "Ver orden" plus the module's icon buttons. `viewButtonProps` carries extra attributes for the view button, such as
// the Designer's data-designer-order-open used to restore focus. `primary` replaces the view button with the section's
// own main action (Créditos: "Saldar" or "Ver facturas"); `buttonsClassName` adds classes to the icon-button group.
export function WorkbenchCardActions({ onView, viewButtonProps = {}, section = "pd", primary = null, buttonsClassName = "", children = null }) {
  return (
    <>
      {primary || (
        <button className="card-action-btn view-text" {...viewButtonProps} onClick={(event) => { event.stopPropagation(); onView?.(event); }} title="Ver orden" aria-label="Ver orden">
          {section === "pq" ? "Ver orden" : <span className="ps-order-card-view-label">Ver orden</span>}
          <Icons.Eye aria-hidden="true" />
        </button>
      )}
      <div className={buttonsClassName ? `ps-order-card-action-buttons ${buttonsClassName}` : "ps-order-card-action-buttons"}>
        {children}
      </div>
    </>
  );
}
