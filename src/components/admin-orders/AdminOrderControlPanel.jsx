// What the admin can do with one order: responsibles, stage, payment and control. The catalogue comes from
// admin_order_action_policy, so this panel never decides permissions: it shows what the database allows and, when
// something is not possible yet, why. Every command asks for a reason and stays in the order history.
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../../../supabaseClient";
import { getAdminActionPresentation } from "../../utils/adminActionPresentation";
import { ARCHIVE_MODULES, canArchiveOrder } from "../../utils/archive";
import { ORDER_STATUS, isPaymentProductionEligible } from "../../utils/constants";
import { Icons } from "../../utils/icons";
import { toUserMessage } from "../../utils/userFacingError";
import AdminAdvancedActionModal from "../orders/AdminAdvancedActionModal";
import AdminManageFilesModal from "../orders/AdminManageFilesModal";
import "../orders/SemiAdminOperationalPanel.css";
import "./AdminOrderControlPanel.css";

const MODULES = [
  { id: "responsibles", kicker: "Equipo", title: "Responsables" },
  { id: "move", kicker: "Etapa", title: "Mover la orden" },
  { id: "payment", kicker: "Caja", title: "Pago" },
  { id: "control", kicker: "Orden", title: "Control" },
];
const RESPONSIBLE_FIELDS = {
  assign_seller: "seller_id",
  set_designer_assignee: "designer_id",
  set_quote_assignee: "quote_id",
  set_delivery_assignee: "delivery_id",
};

function ActionRow({ item, detail, busy, onRun }) {
  const { title, description, Icon } = getAdminActionPresentation(item);
  const unavailable = item.available === false;
  return (
    <li>
      <button type="button" className={`aoc-action is-${item.key}`} disabled={busy || unavailable} onClick={() => onRun(item)}>
        <span className="aoc-action__icon" aria-hidden="true"><Icon /></span>
        <span className="aoc-action__copy">
          <strong>{title}</strong>
          <small>{unavailable ? item.disabled_reason : detail || description}</small>
        </span>
        {!unavailable && <Icons.ChevronRight aria-hidden="true" />}
      </button>
    </li>
  );
}

export default function AdminOrderControlPanel({
  order,
  profiles = [],
  currentUserId = null,
  busy = false,
  onRunAction,
  onRefreshOrder,
  onEdit,
  onArchive,
  onAuthorizeProduction,
}) {
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState("");
  const [activeAction, setActiveAction] = useState(null);
  const [retry, setRetry] = useState(0);
  const orderId = order?.id;

  useEffect(() => {
    if (!orderId) return undefined;
    let active = true;
    setError("");
    supabase.rpc("admin_get_order_command_catalog", { p_order_id: orderId }).then(({ data, error: requestError }) => {
      if (!active) return;
      setCatalog(requestError ? null : data);
      if (requestError) setError(toUserMessage(requestError, "No se pudieron cargar las acciones de la orden.").message);
    });
    return () => { active = false; };
  }, [orderId, order?.updated_at, retry]);

  const namesById = useMemo(() => new Map(profiles.map((item) => [item.id, item.name || item.email || "Usuario"])), [profiles]);
  const refreshCatalog = useCallback(() => setRetry((value) => value + 1), []);

  if (!order) return null;
  if (error) {
    return (
      <div className="sa-op-workspace">
        <div className="sa-op-notice sa-op-notice--error" role="alert">{error}</div>
        <div className="sa-op-action-line">
          <button type="button" className="sa-op-button sa-op-button--soft" onClick={refreshCatalog}>Reintentar</button>
        </div>
      </div>
    );
  }
  if (!catalog) return <p className="sa-op-notice" role="status">Cargando acciones disponibles…</p>;

  // Screen-only shortcuts that already have their own guarded command.
  const shortcuts = [
    order.status === ORDER_STATUS.IN_QUOTE && catalog.operational_status !== "blocked" && !order.production_authorized_at
      && isPaymentProductionEligible(order.payment_status) && onAuthorizeProduction
      && { key: "authorize_production", module: "move", run: onAuthorizeProduction },
    (catalog.internal_actions || []).some((item) => item.key === "edit_order") && onEdit
      && { key: "edit_order", module: "control", run: onEdit },
    onArchive && canArchiveOrder(order, ARCHIVE_MODULES.ADMIN, currentUserId)
      && { key: "archive_order", module: "control", run: onArchive },
  ].filter(Boolean);
  const items = [...(catalog.actions || []), ...(catalog.unavailable_actions || []), ...shortcuts];

  const getDetail = ({ key }) => {
    const field = RESPONSIBLE_FIELDS[key];
    if (field) return order[field] ? `Ahora: ${namesById.get(order[field]) || "Asignado"}` : "Sin asignar";
    return "";
  };
  const runItem = (item) => (item.run ? item.run(order) : setActiveAction(item));
  // The command carries the version of the order the catalogue described. If someone changed it meanwhile, the database
  // rejects it and both the order and its actions are read again.
  const confirmAction = async (command) => {
    try {
      await onRunAction({ ...command, expectedUpdatedAt: catalog.expected_updated_at });
    } catch (commandError) {
      onRefreshOrder?.();
      refreshCatalog();
      throw commandError;
    }
    setActiveAction(null);
  };
  const closeFiles = async () => {
    setActiveAction(null);
    await onRefreshOrder?.();
    refreshCatalog();
  };

  return (
    <div className="sa-op-workspace aoc-root" aria-busy={busy}>
      {catalog.operational_status === "blocked" && (
        <div className="sa-op-notice sa-op-notice--error" role="status">
          <strong>Orden bloqueada.</strong> {catalog.blocked_reason_detail || "Reanúdala para volver a trabajarla."}
        </div>
      )}
      {MODULES.map(({ id, kicker, title }) => {
        const moduleItems = items.filter((item) => item.module === id);
        if (moduleItems.length === 0) return null;
        return (
          <section key={id} className="sa-op-card" aria-labelledby={`aoc-${id}-title`}>
            <div className="sa-op-card-heading">
              <span className="sa-op-card-kicker">{kicker}</span>
              <h4 id={`aoc-${id}-title`}>{title}</h4>
            </div>
            <ul className="aoc-actions">
              {moduleItems.map((item) => (
                <ActionRow key={item.key} item={item} detail={getDetail(item)} busy={busy} onRun={runItem} />
              ))}
            </ul>
          </section>
        );
      })}

      {activeAction && createPortal(activeAction.key === "manage_files" ? (
        <AdminManageFilesModal
          open
          order={order}
          profiles={profiles}
          onClose={closeFiles}
          onRefreshActions={refreshCatalog}
          capabilities={activeAction.requirements?.capabilities || []}
        />
      ) : (
        <AdminAdvancedActionModal
          open
          actionKey={activeAction.key}
          action={activeAction}
          order={order}
          profiles={profiles}
          currentUserId={currentUserId}
          onConfirm={confirmAction}
          onClose={() => setActiveAction(null)}
        />
      ), document.body)}
    </div>
  );
}
