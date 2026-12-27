// The bell of BoardHeader, wired to useNotifications (`notif`). A section that shows only some of the notifications
// passes its own `notifications`, `toasts` and `unreadCount`.
import NotificationCenter from "../../NotificationCenter";

export default function BoardBell({
  notif,
  notifications = notif.notifications,
  toasts = notif.toasts,
  unreadCount = notif.unreadCount,
  orders,
  onOpenOrder,
  onOpenOrderId,
  onOpenCredit,
}) {
  return (
    <NotificationCenter
      notifications={notifications}
      unreadCount={unreadCount}
      toasts={toasts}
      onMarkAsRead={notif.markAsRead}
      onMarkAllAsRead={notif.markAllAsRead}
      onArchive={notif.archive}
      onDelete={notif.deleteNotification}
      onDismissToast={notif.dismissToast}
      toastClassName="ob-toasts"
      pushState={notif.pushState}
      pushEnabled={notif.pushEnabled}
      pushLoading={notif.pushLoading}
      pushError={notif.pushError}
      onEnablePush={notif.enablePush}
      onDisablePush={notif.disablePush}
      orders={orders}
      onOpenOrder={onOpenOrder}
      onOpenOrderId={onOpenOrderId}
      onOpenCredit={onOpenCredit}
    />
  );
}
