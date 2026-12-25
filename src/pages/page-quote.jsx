import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ArchiveOrderWindow from "../components/orders/ArchiveOrderWindow";
import ReturnOrderWindow from "../components/orders/ReturnOrderWindow";
import LinkClientWindow from "../components/quote/LinkClientWindow";
import PaymentWindow from "../components/quote/PaymentWindow";
import QuoteCredits from "../components/quote/QuoteCredits";
import QuoteOrderPage from "../components/quote/QuoteOrderPage";
import QuoteOrders from "../components/quote/QuoteOrders";
import BoardToast from "../components/workbench/BoardToast";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import { useAuth } from "../hooks/useAuth";
import { useClients } from "../hooks/useClients";
import { useCreditsAddress } from "../hooks/useCreditsAddress";
import { forgetKeptState } from "../hooks/useKeptState";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderPage } from "../hooks/useOrderPage";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import { useQuoteCredits } from "../hooks/useQuoteCredits";
import { useQuoteOrders } from "../hooks/useQuoteOrders";
import { useToast } from "../hooks/useToast";
import { acknowledgeReturn, authorizeProduction, linkOrderClient, returnOrderFromQuote, savePayment } from "../services/quoteOrdersService";
import { archiveOrder } from "../utils/archive";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { ARCHIVE_MODULES } from "../utils/constants";
import { copyText } from "../utils/copyText";
import { getOrderActionError, isOrderStale } from "../utils/orderStale";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { canAuthorizeProduction } from "../utils/quoteOrderRules";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

const LOST_ORDER = "No se pudo abrir la orden. Puede que ya no esté a tu nombre.";

export default function PageQuote() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const userId = user?.id;
  const { orders, loaded, loading, error, names, paidToday, refresh, refreshOrder, patchOrder } = useQuoteOrders(userId);
  const credits = useQuoteCredits(userId);
  const address = useCreditsAddress();
  // The window over the list: { key, order }. `key` is the action that opened it.
  const [dialog, setDialog] = useState(null);
  // The order whose client is being chosen; the payment behind it keeps what was written.
  const [linkingId, setLinkingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, showToast] = useToast();
  const clients = useClients(linkingId ? userId : null);
  const notif = useNotifications(userId);
  const reviews = useOrderEventReviews(userId);
  const returns = useOrderReturnHandoffs(userId);
  const newOrders = useNewOrderAssignments(userId, "quote");

  const closeDialog = () => setDialog(null);

  // An order opens in its own page, over the list, with its own address.
  const { id: openId, order: openOrder, open: viewOrder, close: closeOrder } = useOrderPage({
    orders,
    ready: loaded,
    onOpen: (order) => {
      if (newOrders.pendingByOrder[order.id]) void newOrders.acknowledgeOrder(order.id);
      void refreshOrder(order.id);
    },
    onMissing: () => showToast(LOST_ORDER, "error"),
  });
  const isOverList = Boolean(openOrder) || (Boolean(openId) && loading);

  // Runs one step of the order. The window that asked for it closes only if the step was saved.
  const run = async ({ order, request, patch, done, failure, close = closeDialog }) => {
    if (saving) return false;
    setSaving(true);
    const { error: stepError } = await request();
    setSaving(false);
    if (stepError) {
      showToast(getOrderActionError(stepError, failure, "page-quote"), "error");
      if (isOrderStale(stepError)) void refreshOrder(order.id);
      return false;
    }
    if (patch) patchOrder(order.id, patch);
    close();
    showToast(done);
    void Promise.all([refresh(), returns.refresh()]);
    return true;
  };

  // Answers what usePaymentForm asks for.
  const saveOrderPayment = async (order, draft) => {
    const { error: paymentError, order: left } = await savePayment(order, draft);
    const fresh = await refreshOrder(order.id);
    // Only the code was saved, and the order could not be read again.
    if (!fresh && left) patchOrder(order.id, left);
    if (paymentError) {
      return { ok: false, problem: getOrderActionError(paymentError, "No se pudo guardar el pago.", "page-quote"), order: fresh || left || order };
    }
    void Promise.all([refresh(), credits.refresh()]);
    return { ok: true, order: fresh || order };
  };
  const authorize = (order) => run({
    order,
    request: () => authorizeProduction(order),
    done: "Producción autorizada",
    failure: "No se pudo autorizar Producción. Revisa el pago y los archivos.",
  });
  // From the list, the next step is offered right there.
  const saveAndClose = async (order, draft) => {
    const answer = await saveOrderPayment(order, draft);
    if (!answer.ok) return answer;
    closeDialog();
    const next = canAuthorizeProduction(answer.order) ? { label: "Autorizar Producción", onClick: () => authorize(answer.order) } : null;
    showToast(draft.status ? "Pago guardado" : "Código guardado", "success", next);
    return answer;
  };
  const returnOrder = async (reason) => {
    const { order } = dialog;
    const saved = await run({
      order,
      request: () => returnOrderFromQuote(order, reason),
      done: "Orden devuelta",
      failure: "No se pudo devolver la orden.",
    });
    if (saved && openOrder) closeOrder();
  };
  const archive = async () => {
    const saved = await run({
      order: dialog.order,
      request: () => archiveOrder(dialog.order, ARCHIVE_MODULES.QUOTE),
      patch: { is_archived_quote: true },
      done: "Orden archivada",
      failure: "No se pudo archivar la orden.",
    });
    if (saved && openOrder) closeOrder();
  };
  const linkingOrder = linkingId && orders.find((order) => order.id === linkingId);
  const linkClient = (client) => run({
    order: linkingOrder,
    request: () => linkOrderClient(linkingOrder, client),
    patch: { client_id: client.id, client_name: client.name, client_contact: client.phone },
    done: "Cliente guardado",
    failure: "No se pudo guardar el cliente de la orden.",
    close: () => setLinkingId(null),
  });
  const seeReturn = async (handoff) => {
    setSaving(true);
    const { error: seenError } = await acknowledgeReturn(handoff);
    setSaving(false);
    if (seenError) {
      showToast(getOrderActionError(seenError, "No se pudo guardar que la viste. Inténtalo de nuevo.", "page-quote"), "error");
      return;
    }
    void Promise.all([returns.refresh(), notif.refresh()]);
  };
  const copyLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Inténtalo de nuevo.", copied ? "success" : "error");
  };

  // Runs the button pressed on a card, a row or the open order (utils/quoteOrderView.js names the actions).
  const handleAction = (action, order) => {
    if (action.key === "view") viewOrder(order);
    else if (action.key === "authorize") void authorize(order);
    else if (action.key === "copy_link") void copyLink(order);
    else if (action.key === "link_client") setLinkingId(order.id);
    else {
      setDialog({ key: action.key, order });
      if (action.key === "pay") void refreshOrder(order.id);
    }
  };

  const reload = async () => {
    const answers = await Promise.all([refresh(), credits.refresh()]);
    if (answers.some((answer) => !answer)) showToast("No se pudo actualizar todo. Revisa tu conexión.", "error");
  };

  // The windows always show the newest version of their order.
  const windowOf = (key) => (dialog?.key === key ? orders.find((order) => order.id === dialog.order.id) || dialog.order : null);
  const payingOrder = windowOf("pay");
  const returningOrder = windowOf("return");

  const header = {
    title: "Caja",
    person: profile?.name || "Caja",
    dateLabel: new Date().toLocaleDateString("es-DO", { weekday: "long", month: "long", day: "numeric" }),
    onLogout: async () => {
      await signOut();
      forgetKeptState();
      navigate("/");
    },
  };
  const listHeader = {
    ...header,
    actions: [
      { label: "Órdenes", icon: "receipt", active: !address.isOpen, onClick: address.openOrders },
      { label: "Créditos", icon: "clock", active: address.isOpen, onClick: address.openList },
    ],
    onRefresh: reload,
  };
  const bell = (
    <BoardBell
      notif={notif}
      toasts={notif.toasts.filter((item) => !isConfirmedOnPage(item, userId))}
      orders={orders}
      onOpenOrder={(order) => viewOrder(order)}
    />
  );

  return (
    <div className="pd-root">
      <QuoteCredits
        credits={credits}
        address={address}
        userId={userId}
        orders={orders}
        header={{ list: listHeader, page: header, bell }}
        covered={isOverList}
        // Its notices wait while something else is being done.
        quiet={!loaded || isOverList || Boolean(dialog || linkingId)}
        onViewOrder={viewOrder}
        onSettled={refresh}
        onMessage={showToast}
      />
      {!address.isOpen && (
        <BoardPage covered={isOverList} header={{ ...listHeader, notifications: !isOverList && bell }}>
          <QuoteOrders
            orders={orders}
            userId={userId}
            loading={loading}
            error={error}
            names={names}
            paidToday={paidToday}
            reviews={reviews.pendingByOrder}
            newOrders={newOrders.pendingByOrder}
            answered={returns.acknowledgementByOrder}
            onRetry={refresh}
            onAction={handleAction}
            busy={saving}
          />
        </BoardPage>
      )}
      {isOverList && (
        <BoardPage key={openId} header={{ ...header, notifications: bell }}>
          {openOrder ? (
            <QuoteOrderPage
              order={openOrder}
              actorId={userId}
              names={names}
              onBack={closeOrder}
              onAction={handleAction}
              onSavePayment={saveOrderPayment}
              busy={saving}
              answered={returns.acknowledgementByOrder[openId] || null}
              onAcknowledgeReturn={seeReturn}
              review={reviews.pendingByOrder[openId] || null}
              onAcknowledgeReview={() => reviews.acknowledgeOrder(openId)}
              acknowledging={reviews.acknowledgingOrderId === openId}
              reviewError={reviews.acknowledgeError}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {payingOrder && (
        <PaymentWindow
          key={payingOrder.id}
          order={payingOrder}
          onSave={saveAndClose}
          onClose={closeDialog}
          onChooseClient={() => setLinkingId(payingOrder.id)}
        />
      )}
      {linkingOrder && (
        <LinkClientWindow
          order={linkingOrder}
          clients={clients.clients}
          loading={clients.clientsLoading}
          onSearch={clients.search}
          busy={saving}
          onClose={() => setLinkingId(null)}
          onConfirm={linkClient}
        />
      )}
      {returningOrder && <ReturnOrderWindow order={returningOrder} busy={saving} onClose={closeDialog} onConfirm={returnOrder} />}
      <ArchiveOrderWindow order={windowOf("archive")} loading={saving} onClose={closeDialog} onConfirm={archive} />
      <BoardToast toast={toast} aside={Boolean(openOrder)} />
    </div>
  );
}
