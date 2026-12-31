import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DeliverOrderWindow from "../components/delivery/DeliverOrderWindow";
import DesignerOrderPage from "../components/designer/DesignerOrderPage";
import DesignerOrders from "../components/designer/DesignerOrders";
import DesignerOrderWindow from "../components/designer/DesignerOrderWindow";
import ExpressFilesWindow from "../components/express/ExpressFilesWindow";
import ExpressWindow from "../components/express/ExpressWindow";
import OrderInvoice from "../components/invoices/OrderInvoice";
import PassOrderWindow from "../components/designer/PassOrderWindow";
import MaterialWindow from "../components/materials/MaterialWindow";
import ArchiveOrderWindow from "../components/orders/ArchiveOrderWindow";
import ProductionAssignmentModal from "../components/orders/ProductionAssignmentModal";
import ReturnedFilesBar from "../components/orders/ReturnedFilesBar";
import ReturnOrderWindow from "../components/orders/ReturnOrderWindow";
import ReturnToCashierWindow from "../components/orders/ReturnToCashierWindow";
import CancelOrderWindow from "../components/seller/CancelOrderWindow";
import { AssignModal } from "../components/ui/AssignModal";
import BoardToast from "../components/workbench/BoardToast";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import ClientWindow from "../components/workbench/orderforms/ClientWindow";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import { useAuth } from "../hooks/useAuth";
import { useClients } from "../hooks/useClients";
import { useDesignerOrders } from "../hooks/useDesignerOrders";
import { useExpressOrders } from "../hooks/useExpressOrders";
import { forgetKeptState } from "../hooks/useKeptState";
import { useInvoicePage } from "../hooks/useInvoicePage";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import { useProfileName } from "../hooks/useProfileName";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderInvoices } from "../hooks/useOrderInvoices";
import { useOrderPriority } from "../hooks/useOrderPriority";
import { useOrderAddress, useOrderPage } from "../hooks/useOrderPage";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import { useReturnedFiles } from "../hooks/useReturnedFiles";
import { useToast } from "../hooks/useToast";
import { deliverOrder } from "../services/deliveryService";
import {
  cancelDesignerOrder,
  passOrder,
  returnOrderToCashier,
  returnOrderToSales,
  sendOrderToProduction,
  sendOrderToQuote,
} from "../services/designerOrdersService";
import { archiveOrder } from "../utils/archive";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { ARCHIVE_MODULES, ORDER_STATUS } from "../utils/constants";
import { copyText } from "../utils/copyText";
import { describeExpressWork, getMissingExpressFiles } from "../utils/expressRules";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { getOrderActionError, isOrderStale } from "../utils/orderStale";
import { formatToday } from "../utils/serverTime";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

const LOST_ORDER = "No se pudo abrir la orden. Puede que ya no esté a tu nombre.";

export default function PageDesigner() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const userId = user?.id;
  const { id: addressId } = useOrderAddress();
  // What is written in the search of the list.
  const [search, setSearch] = useState("");
  const { orders, isReady, isSearching, loading, error, edited, refresh, refreshOrder, patchOrder, markSeen } = useDesignerOrders(userId, { search: search.trim(), openId: addressId });
  // The window over the list: { key, order }. `key` is the action that opened it.
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, showToast] = useToast();
  const { clients, clientsLoading, addClient, search: searchClients } = useClients(userId);
  const recentClientIds = useMemo(() => orders.map((order) => order.client_id), [orders]);
  const sellerName = useProfileName(dialog?.key === "return_to_sales" ? dialog.order.seller_id : null);
  const notif = useNotifications(userId);
  const reviews = useOrderEventReviews(userId);
  const returns = useOrderReturnHandoffs(userId);
  const newOrders = useNewOrderAssignments(userId, "design");
  const invoices = useOrderInvoices(userId);

  const express = useExpressOrders({ onChanged: async () => (await Promise.all([refresh(), invoices.refresh()]))[0], onMessage: showToast });

  const closeDialog = () => setDialog(null);

  // An order opens in its own page, over the list, with its own address.
  const { id: openId, order: openOrder, part, open: viewOrder, close: closeOrder } = useOrderPage({
    orders,
    ready: isReady,
    onOpen: (order) => {
      markSeen(order.id);
      if (newOrders.pendingByOrder[order.id]) void newOrders.acknowledgeOrder(order.id);
      void refreshOrder(order.id);
    },
    onMissing: () => showToast(LOST_ORDER, "error"),
  });
  const invoicePage = useInvoicePage({ findOrder: (id) => orders.find((order) => order.id === id), ready: isReady, invoices, actorId: userId });
  const isInvoiceOpen = Boolean(invoicePage.order) || invoicePage.isOpening;
  const isOverList = isInvoiceOpen || Boolean(openOrder) || (Boolean(openId) && !isReady && !error);

  const returnedFiles = useReturnedFiles({ orders, userId, openId, isSoundOn: !notif.notificationSoundLoading && notif.notificationSoundEnabled });

  // Runs one step of the order. The window that asked for it closes only if the step was saved.
  const run = async ({ order, request, patch, done, failure }) => {
    if (saving) return false;
    setSaving(true);
    const { error: stepError } = await request();
    setSaving(false);
    if (stepError) {
      showToast(getOrderActionError(stepError, failure, "page-designer"), "error");
      // The window stays open over the newest version, so that trying again works.
      const fresh = isOrderStale(stepError) && await refreshOrder(order.id);
      if (fresh) setDialog((current) => current && { ...current, order: fresh });
      return false;
    }
    if (patch) patchOrder(order.id, patch);
    closeDialog();
    showToast(done);
    void Promise.all([refresh(), returns.refresh(), invoices.refresh()]);
    return true;
  };

  const sendToQuote = (quoteUserId) => run({
    order: dialog.order,
    request: () => sendOrderToQuote(dialog.order, quoteUserId),
    patch: { status: ORDER_STATUS.IN_QUOTE, return_reason: null, returned_to_designer_at: null },
    done: "Enviada a Caja",
    failure: "No se pudo enviar a Caja. Revisa que tenga su voucher y sus archivos con área.",
  });
  const sendToProduction = (assignments) => run({
    order: dialog.order,
    request: () => sendOrderToProduction(dialog.order, assignments),
    patch: { status: ORDER_STATUS.IN_PRODUCTION },
    done: "Enviada a Producción",
    failure: "No se pudo enviar la orden a Producción.",
  });
  const returnToSales = async (reason) => {
    const { order } = dialog;
    const saved = await run({
      order,
      request: () => returnOrderToSales(order, reason),
      done: "Orden devuelta",
      failure: "No se pudo devolver la orden.",
    });
    if (saved) closeOrder();
  };
  const cancel = (reason) => run({
    order: dialog.order,
    request: () => cancelDesignerOrder(dialog.order, reason),
    patch: { status: ORDER_STATUS.CANCELLED, cancellation_reason: reason },
    done: "Orden cancelada",
    failure: "No se pudo cancelar la orden.",
  });
  const pass = async (person, note) => {
    const saved = await run({
      order: dialog.order,
      request: () => passOrder(dialog.order, person.id, note),
      done: `Ahora la lleva ${person.name}`,
      failure: "No se pudo pasar la orden.",
    });
    if (saved && openOrder) closeOrder();
  };
  const changePriority = useOrderPriority({ onSaved: (order) => refreshOrder(order.id), onMessage: showToast });
  const returnToCashier = (note) => run({
    order: dialog.order,
    request: () => returnOrderToCashier(returns.incomingByOrder[dialog.order.id], note),
    patch: { status: ORDER_STATUS.IN_QUOTE, return_reason: null, returned_to_designer_at: null },
    done: "Regresó a Caja",
    failure: "No se pudo regresar la orden a Caja.",
  });
  const deliver = (draft) => run({
    order: dialog.order,
    request: () => deliverOrder(dialog.order, draft),
    done: "Orden entregada. Entrega ya recibió el aviso.",
    failure: "No se pudo registrar la entrega.",
  });
  const archive = () => run({
    order: dialog.order,
    request: () => archiveOrder(dialog.order, ARCHIVE_MODULES.DESIGNER),
    patch: { is_archived_designer: true },
    done: "Orden archivada",
    failure: "No se pudo archivar la orden.",
  });
  const copyLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Inténtalo de nuevo.", copied ? "success" : "error");
  };

  // Runs the button pressed on a card, a row or the open order (utils/designerOrderView.js names the actions).
  const handleAction = (action, order) => {
    if (action.key === "view") viewOrder(order);
    else if (action.key === "files") viewOrder(order, "files");
    else if (action.key === "invoice") invoicePage.open(order);
    else if (action.key === "copy_link") void copyLink(order);
    else if (action.key === "priority") void changePriority(order);
    else setDialog({ key: action.key, order });
  };

  const createOrder = (client = null, work = "") => setDialog({ key: "create", client, work });
  const createExpress = async (orderId, draft) => {
    const answer = await express.create(orderId, draft);
    if (!answer.problem) closeDialog();
    return answer;
  };
  const handleOrderSaved = (order) => {
    const isNew = dialog.key === "create";
    closeDialog();
    showToast(
      isNew ? "Orden creada" : "Cambios guardados",
      "success",
      isNew ? { label: "Subir archivos", onClick: () => viewOrder(order, "files") } : null
    );
    void Promise.all([refreshOrder(order.id), refresh(), isNew && notif.refresh({ showNewToasts: true })]);
  };
  const handleClientSaved = (client, { reusedExisting = false } = {}) => {
    addClient(client);
    closeDialog();
    showToast(
      reusedExisting ? `${client.name} ya estaba en tus clientes` : `${client.name} quedó guardado`,
      "success",
      { label: "Crear su orden", onClick: () => createOrder(client) }
    );
  };
  const handleMaterialSaved = (name) => {
    closeDialog();
    showToast(`${name} quedó guardado`);
  };
  const reload = async () => {
    if (!await refresh()) showToast("No se pudieron actualizar las órdenes. Revisa tu conexión.", "error");
  };

  const windowOf = (key) => (dialog?.key === key ? dialog.order : null);
  const handoff = openOrder ? returns.incomingByOrder[openOrder.id] || null : null;
  const review = openOrder ? reviews.pendingByOrder[openOrder.id] || null : null;

  const header = {
    title: "Diseño",
    person: user?.user_metadata?.display_name || user?.displayName || user?.email?.split("@")[0] || "Diseñador",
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
      onOpenOrder={(order) => viewOrder(order)}
    />
  );

  const notice = <ReturnedFilesBar files={returnedFiles.shown} onOpen={(order) => viewOrder(order, "files")} onClose={returnedFiles.close} />;

  return (
    <div className="pd-root">
      <BoardPage
        notice={notice}
        covered={isOverList}
        header={{
          ...header,
          actions: [
            ...(invoices.enabled ? [{ label: "Factura express", icon: "bolt", primary: true, onClick: () => setDialog({ key: "express" }) }] : []),
            { label: "Nueva orden", icon: "plus", primary: true, onClick: () => createOrder() },
            { label: "Agregar cliente", icon: "user", onClick: () => setDialog({ key: "client" }) },
            { label: "Agregar material", icon: "box", onClick: () => setDialog({ key: "material" }) },
          ],
          onRefresh: reload,
          notifications: !isOverList && bell,
        }}
      >
        <DesignerOrders
          orders={orders}
          invoices={invoices}
          uploads={express.uploads}
          userId={userId}
          loading={loading}
          error={error}
          search={search}
          onSearchChange={setSearch}
          isSearching={isSearching}
          reviews={reviews.pendingByOrder}
          newOrders={newOrders.pendingByOrder}
          edited={edited}
          onRetry={refresh}
          onCreate={() => createOrder()}
          onAction={handleAction}
          busy={saving}
        />
      </BoardPage>
      {isInvoiceOpen && (
        <BoardPage key={`invoice-${invoicePage.order?.id}`} notice={notice} header={{ ...header, notifications: bell }}>
          {invoicePage.order ? (
            <OrderInvoice
              order={invoicePage.order}
              invoice={invoicePage.invoice}
              canWrite={invoicePage.canWrite}
              share
              actorId={userId}
              onBack={invoicePage.close}
              onSaved={() => Promise.all([invoices.refresh(), refreshOrder(invoicePage.order.id), returns.refresh()])}
              onMessage={showToast}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {(openOrder || (openId && loading)) && (
        <BoardPage key={openId} notice={notice} covered={isInvoiceOpen} header={{ ...header, notifications: !isInvoiceOpen && bell }}>
          {openOrder ? (
            <DesignerOrderPage
              order={openOrder}
              actorId={userId}
              startAt={part}
              onBack={closeOrder}
              onAction={handleAction}
              onRefresh={refreshOrder}
              onMessage={showToast}
              busy={saving}
              invoice={invoices.byOrder[openId] || null}
              invoicesOn={invoices.enabled}
              fileUpload={express.uploads[openId]}
              isDesigner
              handoff={handoff}
              returns={returns.historyByOrder[openId]}
              review={review}
              onAcknowledgeReview={() => reviews.acknowledgeOrder(openId)}
              acknowledging={reviews.acknowledgingOrderId === openId}
              reviewError={reviews.acknowledgeError}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {["create", "edit"].includes(dialog?.key) && (
        <DesignerOrderWindow
          order={dialog.order}
          initialClient={dialog.client}
          initialWork={dialog.work}
          userId={userId}
          clients={clients}
          clientsLoading={clientsLoading}
          recentClientIds={recentClientIds}
          onClientSearch={searchClients}
          onClientSaved={addClient}
          onReload={refreshOrder}
          onClose={closeDialog}
          onSaved={handleOrderSaved}
        />
      )}
      {dialog?.key === "express" && (
        <ExpressWindow
          userId={userId}
          clients={clients}
          clientsLoading={clientsLoading}
          recentClientIds={recentClientIds}
          onClientSearch={searchClients}
          onClientSaved={addClient}
          onClose={closeDialog}
          onCreate={createExpress}
          onFull={(draft) => createOrder(draft.client, describeExpressWork(draft))}
        />
      )}
      {windowOf("express_file") && (
        <ExpressFilesWindow
          order={dialog.order}
          missing={getMissingExpressFiles(dialog.order)}
          onClose={closeDialog}
          onSave={(files) => {
            closeDialog();
            void express.upload(dialog.order.id, files);
          }}
        />
      )}
      {dialog?.key === "client" && (
        <ClientWindow
          onClose={closeDialog}
          onDone={handleClientSaved}
          onCreateOrder={createOrder}
          userId={userId}
        />
      )}
      {dialog?.key === "material" && <MaterialWindow onClose={closeDialog} onDone={handleMaterialSaved} />}
      <AssignModal
        open={Boolean(windowOf("send_to_quote"))}
        order={windowOf("send_to_quote")}
        role="quote"
        defaultUserId={dialog?.order?.quote_id || ""}
        loading={saving}
        onClose={closeDialog}
        onConfirm={sendToQuote}
      />
      <ProductionAssignmentModal
        open={Boolean(windowOf("route_production"))}
        order={windowOf("route_production")}
        loading={saving}
        onClose={closeDialog}
        onConfirm={sendToProduction}
      />
      {windowOf("return_to_cashier") && handoff && (
        <ReturnToCashierWindow order={dialog.order} handoff={handoff} busy={saving} onClose={closeDialog} onConfirm={returnToCashier} />
      )}
      {windowOf("return_to_sales") && (
        <ReturnOrderWindow order={dialog.order} to="sales" personName={sellerName} busy={saving} onClose={closeDialog} onConfirm={returnToSales} />
      )}
      {windowOf("cancel") && <CancelOrderWindow order={dialog.order} cancelling={saving} onClose={closeDialog} onCancel={cancel} />}
      {windowOf("pass") && <PassOrderWindow order={dialog.order} userId={userId} busy={saving} onClose={closeDialog} onConfirm={pass} />}
      {windowOf("deliver") && (
        <DeliverOrderWindow
          order={dialog.order}
          note="Queda guardada a tu nombre, y Entrega recibe el aviso."
          busy={saving}
          onClose={closeDialog}
          onConfirm={deliver}
        />
      )}
      <ArchiveOrderWindow order={windowOf("archive")} loading={saving} onClose={closeDialog} onConfirm={archive} />
      <BoardToast toast={toast} aside={Boolean(openOrder)} />
    </div>
  );
}
