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

const CREDIT_EVENT_KINDS = new Set([
  "credit_granted",
  "credit_settled",
  "credit_custom_reminder_due",
  "admin_credit_daily_summary",
]);

export const isCreditNotification = (notification) => CREDIT_EVENT_KINDS.has(notification?.metadata?.event_kind);
