import { useState, useEffect, useRef } from "react";
import { toUserMessage } from "../utils/userFacingError";
import { createPortal } from "react-dom";
import { Icons } from "../utils/icons";
import { formatUiTerms } from "../utils/constants";
import { formatMoment } from "../utils/orderStage";
import { filterActiveNotifications, findNotificationOrder, isCreditNotification, NOTIFICATION_ORDER_UNAVAILABLE_MESSAGE } from "../utils/notifications";
import { describePushUnsupportedReason } from "../hooks/useBrowserPush";
import "./NotificationCenter.css";

const TYPE_CONFIG = {
  new_order:       { label: "Nueva orden", icon: "order" },
  order_cancelled: { label: "Cancelada", icon: "cancel" },
  order_returned:  { label: "Devuelta", icon: "return" },
  order_updated:   { label: "Actualizada", icon: "update" },
  order_archived:  { label: "Archivada", icon: "archive" },
  order_completed: { label: "Completada", icon: "complete" },
  order_assigned:  { label: "Asignada", icon: "assign" },
  info:            { label: "Información", icon: "info" },
  system:          { label: "Sistema", icon: "system" },
};

const SUCCESS_EVENT_KINDS = new Set([
  "designer_assigned_confirmation",
  "designer_assigned",
  "quote_assignment_confirmation",
  "quote_assigned",
  "design_routed_confirmation",
  "quote_routed_confirmation",
  "stage_assignment_confirmation",
  "stage_responsibility_assigned",
  "production_file_sent_to_termination",
  "production_file_sent_to_termination_assigned",
  "production_file_transfer_confirmation",
  "production_file_transfer_assigned",
  "semi_admin_confirmation",
]);

function isPaidPaymentNotification(notification) {
  const metadata = notification?.metadata || {};
  const isCanonicalConfirmation = notification?.type === "payment_confirmed"
    || metadata.variant === "payment_confirmed"
    || metadata.event_kind === "payment_confirmed";
  const isLegacyPaidUpdate = notification?.type === "order_updated"
    && metadata.event_kind === "payment_updated"
    && metadata.payment_status === "pagado";

  return isCanonicalConfirmation || isLegacyPaidUpdate;
}

function isProductionAuthorizedNotification(notification) {
  return notification?.metadata?.event_kind === "production_authorized";
}

function getNotificationTitle(notification) {
  if (isPaidPaymentNotification(notification)) return "Pago confirmado";
  if (isProductionAuthorizedNotification(notification)) return "Orden Autorizada";
  return notification?.title;
}

function getTypeClass(type, variant) {
  if (isPaidPaymentNotification({ type, metadata: { variant } })) return "payment";
  const variantMap = {
    success: "completed",
    error: "cancelled",
    warning: "returned",
    info: "info",
    production_assignment: "production-assignment",
    production_reassignment: "production-assignment",
  };
  if (variantMap[variant]) return variantMap[variant];

  const map = {
    new_order: "new", order_cancelled: "cancelled", order_returned: "returned",
    order_updated: "updated", order_archived: "archived", order_completed: "completed",
    order_assigned: "assigned", info: "info", system: "system",
  };
  return map[type] || "info";
}

function getToastPresentation(notification) {
  const metadata = notification.metadata || {};
  const eventKind = metadata.event_kind;

  if (eventKind === "order_created") {
    return { typeClass: "completed", icon: <Icons.Clipboard /> };
  }

  if (isPaidPaymentNotification(notification)) {
    return { typeClass: "payment", icon: <Icons.Money /> };
  }

  if (isProductionAuthorizedNotification(notification)) {
    return { typeClass: "completed", icon: <Icons.Check /> };
  }

  if (
    eventKind === "production_file_sent_to_termination"
    || eventKind === "production_file_sent_to_termination_assigned"
  ) {
    return { typeClass: "info", icon: <Icons.Check /> };
  }

  if (eventKind === "production_assigned" || eventKind === "production_reassigned") {
    return { typeClass: "production-assignment", icon: <Icons.Check /> };
  }

  if (
    eventKind === "production_routed"
    || eventKind === "production_routed_confirmation"
    || eventKind === "delivery_confirmed"
  ) {
    return { typeClass: "completed", icon: <Icons.Check /> };
  }

  if (metadata.variant === "success" || SUCCESS_EVENT_KINDS.has(eventKind)) {
    return { typeClass: "completed", icon: <Icons.Check /> };
  }

  const typeClass = getTypeClass(notification.type, notification.metadata?.variant);
  return {
    typeClass,
    icon: typeClass === "payment" ? <Icons.Money /> : typeClass === "completed" ? <Icons.Check /> : typeClass === "cancelled" ? <Icons.X /> : <Icons.Bell />,
  };
}

function NotificationToast({ notification, onDismiss }) {
  const [progress, setProgress] = useState(100);
  const startTime = useRef(null);

  useEffect(() => {
    startTime.current = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime.current;
      const remaining = Math.max(0, 100 - (elapsed / 5000) * 100);
      setProgress(remaining);
      if (remaining <= 0) clearInterval(interval);
    }, 50);
    return () => clearInterval(interval);
  }, []);

  const { typeClass, icon } = getToastPresentation(notification);

  return (
    <div className={`nc-toast ${typeClass}`} role="alert" aria-live="polite">
      <div className="nc-toast-main">
        <div className="nc-toast-icon">{icon}</div>
        <div className="nc-toast-content">
          <span className="nc-toast-title">{formatUiTerms(getNotificationTitle(notification))}</span>
          <span className="nc-toast-text">{formatUiTerms(notification.message)}</span>
        </div>
        <button className="nc-toast-close" onClick={() => onDismiss(notification.id)} aria-label="Cerrar">
          <Icons.X />
        </button>
      </div>
      <div className="nc-toast-track">
        <div className="nc-toast-progress" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

export default function NotificationCenter({
  notifications = [],
  unreadCount = 0,
  toasts = [],
  toastClassName = "",
  onMarkAsRead,
  onMarkAllAsRead,
  onArchive,
  onDelete,
  onDismissToast,
  onViewAll,
  viewAllLabel = "Ver todas",
  pushState = "unsupported",
  pushEnabled = false,
  pushLoading = false,
  pushError = "",
  onEnablePush,
  onDisablePush,
  orders,
  onOpenOrder,
  onOpenOrderId,
  onOpenCredit,
}) {
  const [open, setOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [pushActionError, setPushActionError] = useState("");
  const panelRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEscape = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  // It rings with each notice that pops up.
  const newestToast = toasts[0]?.id;
  const activeNotifications = filterActiveNotifications(notifications);
  const pushCopy = {
    active: "Recibirás alertas incluso cuando NeonPrint no esté abierto.",
    "permission-needed": "Las alertas están activadas por defecto. Permite al navegador enviarlas.",
    denied: "El permiso está bloqueado. Actívalo desde la configuración del navegador o dispositivo.",
    disabled: "Las notificaciones están desactivadas en este dispositivo.",
    unsupported: "Este navegador o dispositivo no admite notificaciones push.",
  }[pushState] || "Las notificaciones push no están disponibles.";
  const pushUnsupportedReason = pushState === "unsupported" ? describePushUnsupportedReason() : "";
  const handlePushAction = async () => {
    setPushActionError("");
    try {
      const action = pushState === "active" ? onDisablePush : onEnablePush;
      const result = await action?.();
      if (result?.ok === false) {
        setPushActionError(result.message || "No se pudo actualizar la preferencia de notificaciones push.");
      }
    } catch {
      setPushActionError("No se pudo actualizar la preferencia de notificaciones push.");
    }
  };
  const handleViewAll = () => {
    setOpen(false);
    onViewAll?.();
  };
  const runAction = async (action, id, fallbackMessage) => {
    try {
      const result = await action?.(id);
      if (result?.ok === false) {
        setActionError(toUserMessage(result.message, fallbackMessage).message);
        return;
      }
      if (actionError) setActionError("");
    } catch {
      setActionError(fallbackMessage);
    }
  };
  // F5-02: a notification about an order opens that order. The page passes its own list (what this user may see) and
  // its usual "view order" handler; an order no longer in that list explains why instead of doing nothing.
  // A page whose list comes in pages takes the id instead (`onOpenOrderId`), and reads the order itself.
  const canOpenOrders = typeof onOpenOrder === "function" || typeof onOpenOrderId === "function";
  const handleOpenNotificationOrder = (notification) => {
    if (!notification.is_read) {
      Promise.resolve()
        .then(() => onMarkAsRead?.(notification.id))
        .catch(() => {});
    }
    if (onOpenOrderId) {
      setActionError("");
      setOpen(false);
      onOpenOrderId(notification.order_id);
      return;
    }
    const order = findNotificationOrder(notification, orders);
    if (!order) {
      setActionError(NOTIFICATION_ORDER_UNAVAILABLE_MESSAGE);
      return;
    }
    setActionError("");
    setOpen(false);
    onOpenOrder(order);
  };
  // Credit notices belong to a client, not to one order: the admin opens that client's credit from the bell.
  const handleOpenCredit = (notification) => {
    if (!notification.is_read) {
      Promise.resolve()
        .then(() => onMarkAsRead?.(notification.id))
        .catch(() => {});
    }
    setActionError("");
    setOpen(false);
    onOpenCredit(notification);
  };
  const toastRoot = typeof document !== "undefined" ? document.body : null;
  const toastStack = toasts.length > 0 && (
    <div className={`nc-toast-stack ${toastClassName}`.trimEnd()}>
      {toasts.map((n) => (
        <NotificationToast key={n.id} notification={n} onDismiss={onDismissToast} />
      ))}
    </div>
  );

  return (
    <>
      <div className="nc-bell-wrap" ref={panelRef}>
        <button
          className="nc-bell-btn"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={`Notificaciones${unreadCount > 0 ? `, ${unreadCount} sin leer` : ""}`}
        >
          <span key={newestToast} className={`nc-bell-icon${newestToast ? " is-ringing" : ""}`}><Icons.Bell /></span>
          {unreadCount > 0 && <span className="nc-bell-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
        </button>

        {open && (
          <div className="nc-panel">
            <div className="nc-panel-head">
              <div>
                <strong>Notificaciones</strong>
                <span className="nc-unread-badge">
                  <Icons.Bell aria-hidden="true" />
                  {unreadCount} sin leer
                </span>
              </div>
              {activeNotifications.length > 0 && (
                <button className="nc-link-btn" onClick={() => runAction(onMarkAllAsRead, undefined, "No se pudieron marcar las notificaciones como leídas.")}>
                  <Icons.CheckCircle />
                  Marcar todas como leídas
                </button>
              )}
            </div>

            <section className="nc-push-setting" aria-label="Notificaciones push del navegador">
              <div className="nc-push-copy">
                <span className="nc-push-icon" aria-hidden="true"><Icons.Bell /></span>
                <div>
                  <strong>Notificaciones del navegador</strong>
                  <p>{pushCopy}{pushUnsupportedReason ? ` ${pushUnsupportedReason}` : ""}</p>
                  {(pushError || pushActionError) && <span className="nc-push-error" role="alert">{pushError || pushActionError}</span>}
                </div>
              </div>
              {(pushState === "active" || pushState === "permission-needed" || pushState === "disabled") && (
                <button
                  type="button"
                  className={`nc-push-switch${pushEnabled ? " is-enabled" : ""}`}
                  aria-pressed={Boolean(pushEnabled)}
                  onClick={handlePushAction}
                  disabled={pushLoading}
                >
                  {pushLoading
                    ? "Actualizando…"
                    : pushState === "active"
                      ? "Desactivar"
                      : pushState === "permission-needed"
                        ? "Permitir alertas"
                        : "Activar"}
                </button>
              )}
            </section>

            <div className="nc-panel-body">
              {actionError && <p className="nc-action-error" role="alert">{actionError}</p>}
              {activeNotifications.length === 0 ? (
                <div className="nc-empty">
                  <Icons.Bell />
                  <p>No hay notificaciones</p>
                </div>
              ) : (
                activeNotifications.map((n) => {
                  const title = formatUiTerms(getNotificationTitle(n));
                  const orderCode = n.order_id ? `#${n.order_id.slice(0, 8).toUpperCase()}` : "";
                  const opensCredit = typeof onOpenCredit === "function" && isCreditNotification(n);
                  const opensOrder = !opensCredit && canOpenOrders && Boolean(n.order_id);
                  // Spans only: this content may sit inside a <button>.
                  const content = (
                    <>
                      <span className="nc-item-head">
                        <strong>{title}</strong>
                        {orderCode && <span className="nc-item-order">{orderCode}</span>}
                      </span>
                      <span className="nc-item-msg">{formatUiTerms(n.message)}</span>
                      <span className="nc-item-time">
                        <span className="nc-item-moment">{formatMoment(n.created_at)}</span>
                        {opensOrder && <span className="nc-item-open-hint">Ver orden</span>}
                        {opensCredit && <span className="nc-item-open-hint">Ver crédito</span>}
                      </span>
                    </>
                  );
                  return (
                  <div key={n.id} className={`nc-item ${n.is_read ? "read" : "unread"}`}>
                    <div className="nc-item-dot" />
                    {opensOrder || opensCredit ? (
                      <button
                        type="button"
                        className="nc-item-body nc-item-open"
                        onClick={() => (opensCredit ? handleOpenCredit(n) : handleOpenNotificationOrder(n))}
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="nc-item-body">{content}</div>
                    )}
                    <div className="nc-item-actions">
                      {!n.is_read && (
                        <button className="nc-action-btn mark-read" onClick={() => runAction(onMarkAsRead, n.id, "No se pudo marcar la notificación como leída.")} title="Marcar como leída">
                          <Icons.Check />
                        </button>
                      )}
                      <button className="nc-action-btn archive" onClick={() => runAction(onArchive, n.id, "No se pudo archivar la notificación.")} title="Archivar">
                        <Icons.Archive />
                      </button>
                      <button className="nc-action-btn delete" onClick={() => runAction(onDelete, n.id, "No se pudo eliminar la notificación.")} title="Eliminar">
                        <Icons.Trash />
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>

            {onViewAll && (
              <div className="nc-panel-footer">
                <button
                  type="button"
                  className="nc-view-all-btn"
                  onClick={handleViewAll}
                  aria-label="Ver todas las notificaciones"
                >
                  {viewAllLabel}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {toastRoot && toastStack ? createPortal(toastStack, toastRoot) : null}
    </>
  );
}
