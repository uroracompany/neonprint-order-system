// Shortcuts on an order row or card. Everything else the admin can do lives in the detail, under Gestión.
import { Icons } from "../../utils/icons";
import { isOrderStatus, isPaymentProductionEligible, ORDER_STATUS } from "../../utils/constants";

const CLOSED_STATUSES = [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_DELIVERED];

export default function AdminOrderActions({
  order,
  onManage,
  onEdit,
  onAuthorizeProduction,
  onProduction,
  busy = false,
  authorizing = false,
  variant = "table",
}) {
  if (!order) return null;

  const isBlocked = order.operational_status === "blocked";
  const isArchivedForAnyRole = Boolean(
    order.is_archived
    || order.is_archived_admin
    || order.is_archived_designer
    || order.is_archived_quote
    || order.is_archived_production
    || order.is_archived_delivery
  );
  const isReadyForProduction = isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
    && isPaymentProductionEligible(order.payment_status)
    && !isArchivedForAnyRole
    && !isBlocked;
  const isAuthorized = Boolean(order.production_authorized_at && order.production_authorized_by);
  const isBusy = Boolean(busy || authorizing);

  const actions = [
    { key: "edit", label: "Editar orden", icon: <Icons.Edit />, onClick: onEdit, visible: !isBlocked && !CLOSED_STATUSES.includes(order.status) },
    { key: "advanced", label: "Gestionar orden", icon: <Icons.Settings />, onClick: onManage, visible: Boolean(onManage) },
    {
      key: "authorize-production",
      label: authorizing ? "Autorizando Producción..." : "Autorizar Producción",
      icon: <Icons.Check />,
      onClick: onAuthorizeProduction,
      visible: Boolean(onAuthorizeProduction && isReadyForProduction && !order.production_authorized_at),
    },
    { key: "production", label: "Enviar a producción", icon: <Icons.Package />, onClick: onProduction, visible: Boolean(onProduction && isReadyForProduction && isAuthorized) },
  ];

  return (
    <div className="pa-order-table-actions" aria-busy={isBusy || undefined}>
      {actions.filter((action) => action.visible).map((action) => (
        <button
          key={action.key}
          type="button"
          className={`${variant === "card" ? "card-action-btn" : "table-action-btn"} ${action.key}`}
          onClick={(event) => {
            event.stopPropagation(); // the card or row behind the button opens the order
            action.onClick?.(order);
          }}
          title={action.label}
          aria-label={action.label}
          aria-busy={isBusy || undefined}
          disabled={isBusy}
          data-action={action.key}
        >
          <span className="pa-order-action-icon" aria-hidden="true">{action.icon}</span>
        </button>
      ))}
    </div>
  );
}
