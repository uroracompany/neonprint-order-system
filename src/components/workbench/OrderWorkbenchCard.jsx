// Shared order card of the workbench (stage 1A of plan 20261216-seller-semiadmin-admin-modules; built on WorkbenchCard
// since stage 4 of plan 20261221-caja-reusable-components). The order fills the base card's title (client), status and
// id; what differs per module comes in as slots: the header badges, the fields (WorkbenchCardField) and the footer
// actions (WorkbenchCardActions).
import { StatusBadge } from "../ui/Badge";
import { Icons } from "../../utils/icons";
import WorkbenchCard, { WorkbenchCardActions, WorkbenchCardField } from "./WorkbenchCard";

// The slot pieces live with the base card (ADR 0008 stage 4); re-exported so existing imports keep working.
export { WorkbenchCardActions, WorkbenchCardField };

// `as` keeps the element each section renders (Diseño/Ventas a div, Caja an article).
export default function OrderWorkbenchCard({
  order,
  onOpen,
  orderType = "normal",
  statusLabel,
  badges = null,
  fields = null,
  actions = null,
  as = "div",
}) {
  const clientName = order?.client_name || "Sin cliente";
  return (
    <WorkbenchCard
      as={as}
      onClick={onOpen}
      orderType={orderType}
      title={clientName}
      status={<StatusBadge status={order?.status} className="acm-badge" bordered labelOverride={statusLabel} />}
      idLabel={`Orden #${order?.id?.slice(0, 8).toUpperCase()}`}
      badges={badges}
      fields={fields}
      actions={actions}
    />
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
