import { useState } from "react";
import { useNavigate } from "react-router-dom";
import DeliveryOrderPage from "../components/delivery/DeliveryOrderPage";
import DeliveryOrders from "../components/delivery/DeliveryOrders";
import DeliveryWindows from "../components/delivery/DeliveryWindows";
import BoardToast from "../components/workbench/BoardToast";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import { useAuth } from "../hooks/useAuth";
import { useDeliveryOrders } from "../hooks/useDeliveryOrders";
import { forgetKeptState } from "../hooks/useKeptState";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderAddress, useOrderPage } from "../hooks/useOrderPage";
import { useToast } from "../hooks/useToast";
import { acknowledgeCorrected, acknowledgeHandover, deliverOrder, returnToProduction, undoDelivery } from "../services/deliveryService";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { ORDER_STATUS } from "../utils/constants";
import { copyText } from "../utils/copyText";
import { getOrderActionError } from "../utils/orderStale";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { formatToday } from "../utils/serverTime";
import { waitBriefly } from "../utils/waitBriefly";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

export default function PageDelivery() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const userId = user?.id;
  const { id: addressId } = useOrderAddress();
  // What is written in the search of the list.
  const [search, setSearch] = useState("");
  const { orders, isReady, isSearching, loading, error, names, corrections, corrected, debts, forgetCorrected, refresh, refreshOrder, patchOrder } = useDeliveryOrders(userId, { search: search.trim(), openId: addressId });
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
    ready: isReady,
    onOpen: (order) => {
      seeOrder(order);
      void refreshOrder(order.id);
    },
    onMissing: () => showToast("No se pudo abrir la orden. Puede que ya no esté a tu nombre.", "error"),
  });
  const isOrderOpen = Boolean(openOrder) || (Boolean(openId) && !isReady && !error);

  // Runs one step of the order. The window that asked for it closes only if the step was saved.
  // `patch(data)`: how the order looks after the step, before it is read again.
  const run = async (order, { request, patch, done, failure }) => {
    if (saving) return false;
    setSaving(true);
    const { data, error: stepError } = await request();
    if (stepError) {
      setSaving(false);
      showToast(getOrderActionError(stepError, failure, "page-delivery"), "error");
      // Someone did it first, or the server did and its answer never came: there is nothing left to confirm.
      const fresh = await refreshOrder(order.id);
      if (fresh && fresh.status !== order.status) setDialog(null);
      return false;
    }
    if (patch) patchOrder(order.id, patch(data));
    await waitBriefly(refresh());
    setSaving(false);
    setDialog(null);
    showToast(done);
    return true;
  };

  const deliver = async (draft) => {
    const { order } = dialog;
    const saved = await run(order, {
      request: () => deliverOrder(order, draft),
      patch: (row) => ({ status: ORDER_STATUS.IN_DELIVERED, ...(row?.updated_at ? { updated_at: row.updated_at, delivered_at: row.delivered_at } : {}) }),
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
    patch: () => ({ status: ORDER_STATUS.IN_COMPLETED, delivery_confirmations: [] }),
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
          search={search}
          onSearchChange={setSearch}
          isSearching={isSearching}
          corrections={corrections}
          corrected={corrected}
          debts={debts}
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
              debt={debts[openId] || null}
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
      {dialog && <DeliveryWindows action={dialog.key} order={dialogOrder} busy={saving} onClose={() => setDialog(null)} onDeliver={deliver} onReturn={sendBack} onUndo={undo} />}
      <BoardToast toast={toast} aside={Boolean(openOrder)} />
    </div>
  );
}
