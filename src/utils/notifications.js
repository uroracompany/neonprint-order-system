export const isActiveNotification = (notification) => (
  Boolean(notification) &&
  notification.is_archived !== true &&
  notification.deleted_at == null
);

// Confirmation of the user's own action: shown once as a toast, never kept in the bell
// (notify_many stores it read and soft-deleted with metadata.delivery = "toast").
export const isToastOnlyNotification = (notification) => (
  notification?.metadata?.delivery === "toast"
);

export const NOTIFICATION_ORDER_UNAVAILABLE_MESSAGE =
  "Esta orden ya no está en tu lista: puede estar entregada, archivada o asignada a otra persona.";

// The order a notification is about, when it is in the list the page shows this user.
export const findNotificationOrder = (notification, orders) => {
  const orderId = notification?.order_id;
  if (!orderId || !Array.isArray(orders)) return null;
  return orders.find((order) => order?.id === orderId) || null;
};

export const filterActiveNotifications =(notifications = []) => (
  Array.isArray(notifications) ? notifications.filter(isActiveNotification) : []
);

// Toasts may show active notifications and confirmations of the user's own action.
export const filterVisibleToasts = (toasts = []) => (
  Array.isArray(toasts)
    ? toasts.filter((toast) => isActiveNotification(toast) || isToastOnlyNotification(toast))
    : []
);

export const isArchivedNotification = (notification) => (
  Boolean(notification) &&
  notification.is_archived === true &&
  notification.deleted_at == null
);

export const filterArchivedNotifications = (notifications = []) => (
  Array.isArray(notifications) ? notifications.filter(isArchivedNotification) : []
);

export const getActiveUnreadCount = (notifications = []) => (
  filterActiveNotifications(notifications).filter((notification) => !notification.is_read).length
);

export const isAdminEditNotification = (notification) => {
  if (!notification?.metadata) return false;
  const eventKind = notification.metadata.event_kind;
  const sourceModule = notification.metadata.source_module;
  return (
    eventKind === "admin_order_edit_area_notice" ||
    eventKind === "admin_edited_order" ||
    sourceModule === "admin"
  );
};

export const getAdminEditedOrderIds = (notifications = []) => {
  const ids = new Set();
  filterActiveNotifications(notifications).forEach((n) => {
    if (isAdminEditNotification(n) && n.order_id) {
      ids.add(n.order_id);
    }
  });
  return ids;
};

export const buildPendingReviewFromNotifications = (notifications, orderId, seenOrderIds = {}) => {
  if (!orderId) return null;
  if (seenOrderIds[orderId]) return null;

  const adminNotifs = filterActiveNotifications(notifications).filter(
    (n) => n.order_id === orderId && isAdminEditNotification(n)
  );
  if (adminNotifs.length === 0) return null;

  const changedFields = [];
  adminNotifs.forEach((n) => {
    const fields = n.metadata?.changed_fields;
    if (Array.isArray(fields)) {
      fields.forEach((f) => {
        if (f?.label && !changedFields.some((cf) => cf.label === f.label)) {
          changedFields.push({ field: f.field, label: f.label });
        }
      });
    }
  });

  return {
    label: "Editada por admin",
    changed_fields: changedFields,
    order_id: orderId,
  };
};

export const showCreditActionFeedback = (
  notif,
  { variant = "success", title, message, eventKind = "credit_feedback" } = {}
) => {
  if (!notif?.showActionNotification) return null;

  return notif.showActionNotification({
    type: variant === "error" ? "order_cancelled" : "info",
    title,
    label: title,
    message,
    metadata: { event_kind: eventKind, variant },
  });
};

const CREDIT_EVENT_KINDS = new Set([
  "credit_granted",
  "credit_settled",
  "credit_custom_reminder_due",
  "admin_credit_daily_summary",
]);

export const isCreditNotification = (notification) => CREDIT_EVENT_KINDS.has(notification?.metadata?.event_kind);
