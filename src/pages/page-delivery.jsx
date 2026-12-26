import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DeliverOrderWindow from "../components/delivery/DeliverOrderWindow";
import DeliveryOrderPage from "../components/delivery/DeliveryOrderPage";
import DeliveryOrders from "../components/delivery/DeliveryOrders";
import { HandoverStrip } from "../components/delivery/HandoverFiles";
import ReturnToProductionWindow from "../components/delivery/ReturnToProductionWindow";
import BoardToast from "../components/workbench/BoardToast";
import ConfirmWindow from "../components/workbench/ConfirmWindow";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import { useAuth } from "../hooks/useAuth";
import { useDeliveryOrders } from "../hooks/useDeliveryOrders";
import { forgetKeptState } from "../hooks/useKeptState";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderPage } from "../hooks/useOrderPage";
import { useProductionThumbnails } from "../hooks/useProductionThumbnails";
import { useToast } from "../hooks/useToast";
import { acknowledgeCorrected, acknowledgeHandover, deliverOrder, returnToProduction, undoDelivery } from "../services/deliveryService";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { copyText } from "../utils/copyText";
import { getHandoverFiles } from "../utils/deliveryOrderView";
import { getOrderActionError, isOrderStale } from "../utils/orderStale";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { formatToday } from "../utils/serverTime";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

export default function PageDelivery() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const userId = user?.id;
  const { orders, loaded, loading, error, names, corrections, corrected, forgetCorrected, refresh, refreshOrder } = useDeliveryOrders(userId);
  // The window over the list or the order: { key, order }. `key` is the action that opened it.
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, showToast] = useToast();
  const notif = useNotifications(userId);
  const reviews = useOrderEventReviews(userId);
  const newOrders = useNewOrderAssignments(userId, "delivery");

  // Whatever is new about an order stops being new.
  const seeOrder = (order) => {
    if (newOrders.pendingByOrder[order.id]) void newOrders.acknowledgeOrder(order.id);
    if (corrected[order.id]) acknowledgeCorrected(order.id).then(forgetCorrected);
  };
  // An order opens in its own page, over the list, with its own address.
  const { id: openId, order: openOrder, open: viewOrder, close: closeOrder } = useOrderPage({
    orders,
    ready: loaded,
    onOpen: (order) => {
      seeOrder(order);
      void refreshOrder(order.id);
    },
    onMissing: () => showToast("No se pudo abrir la orden. Puede que ya no esté a tu nombre.", "error"),
  });
  const isOrderOpen = Boolean(openOrder) || (Boolean(openId) && loading);

  // Runs one step of the order. The window that asked for it closes only if the step was saved.
  const run = async (order, { request, done, failure }) => {
    if (saving) return false;
    setSaving(true);
    const { error: stepError } = await request();
    if (stepError) {
      setSaving(false);
      showToast(getOrderActionError(stepError, failure, "page-delivery"), "error");
      if (isOrderStale(stepError)) void refreshOrder(order.id);
      return false;
    }
    await refresh();
    setSaving(false);
    setDialog(null);
    showToast(done);
    return true;
  };

  const deliver = async (draft) => {
    const { order } = dialog;
    const saved = await run(order, {
      request: () => deliverOrder(order, draft),
      done: "Orden entregada",
      failure: "No se pudo registrar la entrega.",
    });
    if (saved) seeOrder(order);
  };
  const sendBack = async (fileIds, reason) => {
    const saved = await run(dialog.order, {
      request: () => returnToProduction(dialog.order, fileIds, reason),
      done: "Producción ya recibió la corrección",
      failure: "No se pudo devolver a Producción.",
    });
    if (saved && openOrder) closeOrder();
  };
  const undo = () => run(dialog.order, {
    request: () => undoDelivery(dialog.order),
    done: "La orden volvió a Para entregar",
    failure: "No se pudo deshacer la entrega.",
  });
  const acknowledge = async (order) => {
    const saved = await run(order, {
      request: () => acknowledgeHandover(order.id),
      done: "Listo, queda en Entregadas",
      failure: "No se pudo guardar que la viste. Inténtalo de nuevo.",
    });
    if (saved) seeOrder(order);
  };
  const copyLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Inténtalo de nuevo.", copied ? "success" : "error");
  };

  // Runs the button pressed on a card, a row or the open order (utils/deliveryOrderView.js names the actions).
  const handleAction = (action, order) => {
    if (action.key === "view") viewOrder(order);
    else if (action.key === "acknowledge") void acknowledge(order);
    else if (action.key === "copy_link") void copyLink(order);
    else setDialog({ key: action.key, order });
  };

  // The window always shows the newest version of its order.
  const dialogOrder = dialog && (orders.find((order) => order.id === dialog.order.id) || dialog.order);
  const dialogFiles = useMemo(() => (dialogOrder ? getHandoverFiles(dialogOrder) : []), [dialogOrder]);
  const thumbnails = useProductionThumbnails(useMemo(() => dialogFiles.map(({ file }) => file.order_file_id).filter(Boolean), [dialogFiles]));

  const header = {
    title: "Entrega",
    person: profile?.name || "Entrega",
    dateLabel: formatToday(),
    onLogout: async () => {
      await signOut();
      forgetKeptState();
      navigate("/");
    },
  };
  const bell = (
    <BoardBell
      notif={notif}
      toasts={notif.toasts.filter((item) => !isConfirmedOnPage(item, userId))}
      orders={orders}
      onOpenOrder={viewOrder}
    />
  );
  const reload = async () => {
    if (!await refresh()) showToast("No se pudo actualizar. Revisa tu conexión.", "error");
  };

  return (
    <div className="pd-root">
      <BoardPage covered={isOrderOpen} header={{ ...header, onRefresh: reload, notifications: !isOrderOpen && bell }}>
        <DeliveryOrders
          orders={orders}
          userId={userId}
          loading={loading}
          error={error}
          corrections={corrections}
          corrected={corrected}
          newOrders={newOrders.pendingByOrder}
          reviews={reviews.pendingByOrder}
          onRetry={refresh}
          onAction={handleAction}
          busy={saving}
        />
      </BoardPage>
      {isOrderOpen && (
        <BoardPage key={openId} header={{ ...header, notifications: bell }}>
          {openOrder ? (
            <DeliveryOrderPage
              order={openOrder}
              correction={corrections[openId] || null}
              names={names}
              onAction={handleAction}
              onBack={closeOrder}
              busy={saving}
              review={reviews.pendingByOrder[openId] || null}
              onAcknowledgeReview={() => reviews.acknowledgeOrder(openId)}
              acknowledging={reviews.acknowledgingOrderId === openId}
              reviewError={reviews.acknowledgeError}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {dialog?.key === "deliver" && (
        <DeliverOrderWindow
          order={dialogOrder}
          picture={<HandoverStrip files={dialogFiles} thumbnails={thumbnails} />}
          canNameOther
          busy={saving}
          onClose={() => setDialog(null)}
          onConfirm={deliver}
        />
      )}
      {dialog?.key === "return" && (
        <ReturnToProductionWindow order={dialogOrder} files={dialogFiles} thumbnails={thumbnails} busy={saving} onClose={() => setDialog(null)} onConfirm={sendBack} />
      )}
      {dialog?.key === "undo" && (
        <ConfirmWindow
          title="Deshacer la entrega"
          confirmLabel="Deshacer la entrega"
          busyLabel="Guardando…"
          busy={saving}
          onClose={() => setDialog(null)}
          onConfirm={undo}
        >
          <p>La orden de {dialogOrder.client_name || "este cliente"} vuelve a Para entregar y se borra quién la recibió.</p>
        </ConfirmWindow>
      )}
      <BoardToast toast={toast} aside={Boolean(openOrder)} />
    </div>
  );
}
