import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DeliverOrderWindow from "../components/delivery/DeliverOrderWindow";
import { HandoverStrip } from "../components/delivery/HandoverFiles";
import DesignerOrderPage from "../components/designer/DesignerOrderPage";
import DesignerOrderWindow from "../components/designer/DesignerOrderWindow";
import OrderInvoice from "../components/invoices/OrderInvoice";
import MaterialWindow from "../components/materials/MaterialWindow";
import ProductionAssignmentModal from "../components/orders/ProductionAssignmentModal";
import ReturnOrderWindow from "../components/orders/ReturnOrderWindow";
import ReturnToCashierWindow from "../components/orders/ReturnToCashierWindow";
import CancelOrderWindow from "../components/seller/CancelOrderWindow";
import EditOrderWindow from "../components/seller/EditOrderWindow";
import NewOrderWindow from "../components/seller/NewOrderWindow";
import ReturnedFilesBar from "../components/orders/ReturnedFilesBar";
import CollectOrderInvoice from "../components/semi-admin/CollectOrderInvoice";
import HoldersCard from "../components/semi-admin/HoldersCard";
import SemiAdminOrderPage from "../components/semi-admin/SemiAdminOrderPage";
import SemiAdminOrders from "../components/semi-admin/SemiAdminOrders";
import TakeWindow from "../components/semi-admin/TakeWindow";
import { AssignModal } from "../components/ui/AssignModal";
import BoardToast from "../components/workbench/BoardToast";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import ClientWindow from "../components/workbench/orderforms/ClientWindow";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import { useAuth } from "../hooks/useAuth";
import { useClients } from "../hooks/useClients";
import { useInvoicePage } from "../hooks/useInvoicePage";
import { forgetKeptState } from "../hooks/useKeptState";
import useNewOrderAssignments, { ANY_MODULE } from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderInvoices } from "../hooks/useOrderInvoices";
import { useOrderAddress, useOrderPage } from "../hooks/useOrderPage";
import { useOrderPriority } from "../hooks/useOrderPriority";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import { useProductionThumbnails } from "../hooks/useProductionThumbnails";
import { useSemiAdminOrders } from "../hooks/useSemiAdminOrders";
import { useReturnedFiles } from "../hooks/useReturnedFiles";
import { useToast } from "../hooks/useToast";
import { deliverOrder } from "../services/deliveryService";
import { returnOrderToCashier, sendOrderToProduction } from "../services/designerOrdersService";
import { authorizeProduction, returnOrderFromQuote, savePayment } from "../services/quoteOrdersService";
import { cancelOrder, changeHolder, returnDesignToSales, sendToDesign, sendToQuote, updateOrder } from "../services/semiAdminOrdersService";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { copyText } from "../utils/copyText";
import { getHandoverFiles } from "../utils/deliveryOrderView";
import { getFirstName, isExternalDesign } from "../utils/orderPresentation";
import { getReturnTarget } from "../utils/orderReturn";
import { getOrderCode, isOrderReturned } from "../utils/orderStage";
import { getOrderActionError, isOrderStale } from "../utils/orderStale";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { canCollectInvoice, getHolderId, getSemiAdminStage } from "../utils/semiAdminOrderRules";
import { getAreaName, getHolders, getSemiAdminActions, isDesignedBy } from "../utils/semiAdminOrderView";
import { SEMI_ADMIN_MIN_REASON_LENGTH } from "../utils/sellerOrderRules";
import { formatToday } from "../utils/serverTime";
import { waitBriefly } from "../utils/waitBriefly";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

const LOST_ORDER = "No se pudo abrir la orden. Puede que ya no exista.";
const ROLE_OF_STAGE = { design: "designer", quote: "quote", delivery: "delivery" };
// How long the order just created stays green.
const CREATED_MARK_MS = 8000;

export default function PageSemiAdmin() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const userId = user?.id;
  const actor = useMemo(() => ({ actorId: userId, isSemiAdmin: true }), [userId]);
  const [search, setSearch] = useState("");
  const { id: addressId, open: openAddress } = useOrderAddress();
  const { orders, isReady, loading, isSearching, error, names, refresh, refreshOrder } = useSemiAdminOrders(userId, { search: search.trim(), openId: addressId });
  // The window over the page: { key, order }. `key` is the action that opened it.
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  // The order just created: the first of the list, and green for a moment.
  const [created, setCreated] = useState({ id: null, isNew: false });
  const [toast, showToast] = useToast();
  const { clients, clientsLoading, addClient, search: searchClients } = useClients(userId);
  const recentClientIds = useMemo(() => orders.map((order) => order.client_id), [orders]);
  const notif = useNotifications(userId);
  const reviews = useOrderEventReviews(userId);
  const returns = useOrderReturnHandoffs(userId);
  const newOrders = useNewOrderAssignments(userId, ANY_MODULE);
  const invoices = useOrderInvoices(userId);
  const handedOver = useMemo(() => (dialog?.key === "deliver" ? getHandoverFiles(dialog.order) : []), [dialog]);
  const thumbnails = useProductionThumbnails(useMemo(() => handedOver.map(({ file }) => file.order_file_id).filter(Boolean), [handedOver]));

  useEffect(() => {
    if (!created.isNew) return undefined;
    const timer = setTimeout(() => setCreated((current) => ({ ...current, isNew: false })), CREATED_MARK_MS);
    return () => clearTimeout(timer);
  }, [created]);

  const closeDialog = () => setDialog(null);

  // An order opens in its own page, over the list, with its own address.
  const { id: openId, order: openOrder, part, open: viewOrder, close: closeOrder } = useOrderPage({
    orders,
    ready: isReady,
    onOpen: (order) => {
      if (newOrders.pendingByOrder[order.id]) void newOrders.acknowledgeOrder(order.id);
      void refreshOrder(order.id);
    },
    onMissing: () => showToast(LOST_ORDER, "error"),
  });
  const invoicePage = useInvoicePage({ findOrder: (id) => orders.find((order) => order.id === id), ready: isReady, invoices, actorId: userId });
  const isInvoiceOpen = Boolean(invoicePage.order) || invoicePage.isOpening;
  const isCollecting = Boolean(invoicePage.order) && canCollectInvoice(invoicePage.order, invoicePage.invoice, userId);
  const isOrderOpening = Boolean(openId) && !openOrder && !isReady && !error;
  const isOverList = isInvoiceOpen || Boolean(openOrder) || isOrderOpening;

  const designed = useMemo(() => orders.filter((order) => order.designer_id === userId), [orders, userId]);
  const returnedFiles = useReturnedFiles({ orders: designed, userId, openId, isSoundOn: !notif.notificationSoundLoading && notif.notificationSoundEnabled });

  // What presentSemiAdminOrder needs to know of each order.
  const { byOrder: invoiceByOrder, enabled: invoicesOn } = invoices;
  const { incomingByOrder } = returns;
  const getContext = useCallback((order) => ({
    actorId: userId,
    names,
    invoice: invoiceByOrder[order.id] || null,
    invoicesOn,
    handoff: incomingByOrder[order.id] || null,
  }), [incomingByOrder, invoiceByOrder, invoicesOn, names, userId]);

  // Runs one step of the order. The window that asked for it closes only if the step was saved.
  const run = async ({ order, request, done, failure }) => {
    if (saving) return false;
    setSaving(true);
    const { error: stepError } = await request();
    // Whoever has it and its button change with the step, so the page waits for the new version.
    const fresh = !stepError || isOrderStale(stepError) ? await waitBriefly(refreshOrder(order.id)) : null;
    setSaving(false);
    if (stepError) {
      showToast(getOrderActionError(stepError, failure, "page-semi-admin"), "error");
      // The window stays open over the newest version, so that trying again works.
      if (fresh) setDialog((current) => current && { ...current, order: fresh });
      return false;
    }
    closeDialog();
    showToast(done);
    void Promise.all([refresh(), returns.refresh(), invoices.refresh()]);
    return true;
  };

  const send = (request, area) => (personId) => run({
    order: dialog.order,
    request: () => request(dialog.order, personId),
    done: personId === userId ? `Ahora ${area} la llevas tú.` : `Enviada a ${area}`,
    failure: `No se pudo enviar la orden a ${area}.`,
  });
  const take = (order, reason) => {
    const holder = names[getHolderId(order)];
    return run({
      order,
      request: () => changeHolder(order, userId, reason),
      done: getHolderId(order) ? `Ya la tienes tú.${holder ? ` ${getFirstName(holder)} recibió el aviso.` : ""}` : `Ahora ${getAreaName(order)} la llevas tú.`,
      failure: `No se pudo tomar ${getAreaName(order)}.`,
    });
  };
  const pass = (personId) => run({
    order: dialog.order,
    request: () => changeHolder(dialog.order, personId),
    done: `Pasaste ${getAreaName(dialog.order)}. Quien la recibe ya tiene el aviso.`,
    failure: "No se pudo pasar la orden.",
  });
  const sendToProduction = (assignments) => run({
    order: dialog.order,
    request: () => sendOrderToProduction(dialog.order, assignments),
    done: "Enviada a Producción",
    failure: "No se pudo enviar la orden a Producción.",
  });
  const returnToCashier = (note) => run({
    order: dialog.order,
    request: () => returnOrderToCashier(incomingByOrder[dialog.order.id], note),
    done: "Regresó a Caja",
    failure: "No se pudo regresar la orden a Caja.",
  });
  // From Diseño to whoever created it, or from Caja to whoever sent it.
  const sendBack = (reason) => {
    const { key, order } = dialog;
    const isFromDesign = key === "return_to_sales";
    return run({
      order,
      request: () => (isFromDesign ? returnDesignToSales(order, reason) : returnOrderFromQuote(order, reason)),
      done: isFromDesign || getReturnTarget(order) === "sales" ? "Orden devuelta" : "Devuelta a Diseño",
      failure: "No se pudo devolver la orden.",
    });
  };
  const authorize = (order) => run({
    order,
    request: () => authorizeProduction(order),
    done: "Orden autorizada",
    failure: "No se pudo autorizar la orden.",
  });
  const deliver = (draft) => run({
    order: dialog.order,
    request: () => deliverOrder(dialog.order, draft),
    done: `Orden de ${dialog.order.client_name} entregada. Entrega recibió el aviso.`,
    failure: "No se pudo registrar la entrega.",
  });
  const cancel = (reason) => run({
    order: dialog.order,
    request: () => cancelOrder(dialog.order, reason),
    done: "Orden cancelada",
    failure: "No se pudo cancelar la orden.",
  });
  const changePriority = useOrderPriority({ onSaved: (order) => refreshOrder(order.id), onMessage: showToast });
  const copyLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Inténtalo de nuevo.", copied ? "success" : "error");
  };
  // Answers what usePaymentForm asks for.
  const saveOrderPayment = async (order, draft) => {
    const { error: paymentError, order: left } = await savePayment(order, draft);
    const fresh = await refreshOrder(order.id) || left || order;
    if (paymentError) return { ok: false, problem: getOrderActionError(paymentError, "No se pudo guardar el pago.", "page-semi-admin"), order: fresh };
    showToast("Pago guardado");
    void refresh();
    return { ok: true, order: fresh };
  };
  // EditOrderWindow shows what this throws.
  const saveChanges = async (order, changes) => {
    const { error: saveError } = await updateOrder(order, changes);
    if (saveError) {
      if (isOrderStale(saveError)) void refreshOrder(order.id);
      throw new Error(getOrderActionError(saveError, "No se pudieron guardar los cambios.", "page-semi-admin"));
    }
    handleOrderSaved(order);
  };
  const handleOrderSaved = (order) => {
    closeDialog();
    showToast("Cambios guardados");
    void refreshOrder(order.id);
  };

  // Runs the button pressed on a card or in the open order (utils/semiAdminOrderView.js names the actions).
  const handleAction = (action, order) => {
    if (["view", "pay"].includes(action.key)) viewOrder(order);
    else if (action.key === "files") viewOrder(order, "files");
    else if (["invoice", "collect"].includes(action.key)) invoicePage.open(order);
    else if (action.key === "copy_link") void copyLink(order);
    else if (action.key === "priority") void changePriority(order);
    else if (action.key === "authorize") void authorize(order);
    // With nobody in the stage there is nobody to tell.
    else if (action.key === "take" && !getHolderId(order)) void take(order, "");
    else setDialog({ key: action.key, order });
  };

  const createOrder = (client = null) => setDialog({ key: "create", client });
  const handleOrderCreated = async (order) => {
    closeDialog();
    setSearch("");
    setCreated({ id: order.id, isNew: true });
    void notif.refresh({ showNewToasts: true });
    const saved = await refreshOrder(order.id) || order;
    showToast(`Orden ${getOrderCode(order)} creada`, "success", { label: "Enviar a Diseño", onClick: () => setDialog({ key: "send_to_designer", order: saved }) });
  };
  const handleClientSaved = (client, { reusedExisting = false } = {}) => {
    addClient(client);
    closeDialog();
    showToast(
      reusedExisting ? `${client.name} ya estaba en los clientes` : `${client.name} quedó guardado`,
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
  const refreshInvoice = () => Promise.all([invoices.refresh(), refreshOrder(invoicePage.order.id), returns.refresh()]);

  const windowOf = (key) => (dialog?.key === key ? dialog.order : null);
  const passing = windowOf("pass");
  const passingStage = passing && getSemiAdminStage(passing);
  const editing = windowOf("edit");
  const goesBack = windowOf("return") || windowOf("return_to_sales");
  const context = openOrder && getContext(openOrder);
  const person = user?.user_metadata?.display_name || user?.displayName || user?.email?.split("@")[0] || "Semi-Administrador";
  const clientFields = { userId, clients, clientsLoading, recentClientIds, onClientSearch: searchClients, onClientSaved: addClient };
  const pageProps = openOrder && {
    order: openOrder,
    onBack: closeOrder,
    onAction: handleAction,
    busy: saving,
    returns: returns.historyByOrder[openId],
    review: reviews.pendingByOrder[openId] || null,
    onAcknowledgeReview: () => reviews.acknowledgeOrder(openId),
    acknowledging: reviews.acknowledgingOrderId === openId,
    reviewError: reviews.acknowledgeError,
  };

  const header = {
    title: "Semi-Administrador",
    person,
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
      // It may be one that the list does not have; its address reads it.
      onOpenOrderId={(orderId) => openAddress(orderId)}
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
            { label: "Nueva orden", icon: "plus", primary: true, onClick: () => createOrder() },
            { label: "Agregar cliente", icon: "user", onClick: () => setDialog({ key: "client" }) },
            { label: "Agregar material", icon: "box", onClick: () => setDialog({ key: "material" }) },
          ],
          onRefresh: reload,
          notifications: !isOverList && bell,
        }}
      >
        <SemiAdminOrders
          orders={orders}
          getContext={getContext}
          userId={userId}
          myName={person}
          loading={loading}
          error={error}
          search={search}
          onSearchChange={setSearch}
          isSearching={isSearching}
          newOrders={newOrders.pendingByOrder}
          created={created}
          reviews={reviews.pendingByOrder}
          onRetry={refresh}
          onAction={handleAction}
          busy={saving}
        />
      </BoardPage>
      {(openOrder || isOrderOpening) && (
        <BoardPage key={openId} notice={notice} covered={isInvoiceOpen} header={{ ...header, notifications: !isInvoiceOpen && bell }}>
          {!openOrder && <OrderPageLoading />}
          {openOrder && isDesignedBy(openOrder, context) && (
            <DesignerOrderPage
              {...pageProps}
              actorId={userId}
              startAt={part}
              onRefresh={refreshOrder}
              onMessage={showToast}
              invoice={context.invoice}
              invoicesOn={invoicesOn}
              handoff={context.handoff}
              people={<HoldersCard holders={getHolders(openOrder, context)} myName={person} busy={saving} onAction={(action) => handleAction(action, openOrder)} />}
              moreActions={getSemiAdminActions(openOrder, userId)}
              canArchive={false}
              attendsClient
              canCollect={canCollectInvoice(openOrder, context.invoice, userId)}
            />
          )}
          {openOrder && !isDesignedBy(openOrder, context) && (
            <SemiAdminOrderPage {...pageProps} context={context} myName={person} onRetry={() => refreshOrder(openId)} onSavePayment={saveOrderPayment} />
          )}
        </BoardPage>
      )}
      {isCollecting && (
        <CollectOrderInvoice
          order={invoicePage.order}
          invoice={invoicePage.invoice}
          names={names}
          userId={userId}
          header={header}
          bell={bell}
          onClose={invoicePage.close}
          onSaved={refreshInvoice}
          onMessage={showToast}
        />
      )}
      {isInvoiceOpen && !isCollecting && (
        <BoardPage key={`invoice-${invoicePage.order?.id}`} notice={notice} header={{ ...header, notifications: bell }}>
          {invoicePage.order ? (
            <OrderInvoice
              order={invoicePage.order}
              invoice={invoicePage.invoice}
              canWrite={invoicePage.canWrite}
              actorId={userId}
              share
              onBack={invoicePage.close}
              onSaved={refreshInvoice}
              onMessage={showToast}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {dialog?.key === "create" && <NewOrderWindow {...clientFields} isSemiAdmin initialClient={dialog.client} onClose={closeDialog} onCreated={handleOrderCreated} />}
      {dialog?.key === "client" && <ClientWindow userId={userId} isSemiAdmin onClose={closeDialog} onDone={handleClientSaved} onCreateOrder={createOrder} />}
      {dialog?.key === "material" && <MaterialWindow onClose={closeDialog} onDone={handleMaterialSaved} />}
      {editing && (isDesignedBy(editing, getContext(editing)) ? (
        <DesignerOrderWindow {...clientFields} order={editing} isSemiAdmin onReload={refreshOrder} onClose={closeDialog} onSaved={handleOrderSaved} />
      ) : (
        <EditOrderWindow {...clientFields} order={editing} hasInvoice={Boolean(invoiceByOrder[editing.id]?.code)} actor={actor} onClose={closeDialog} onSave={saveChanges} />
      ))}
      <AssignModal
        open={Boolean(windowOf("send_to_designer"))}
        order={windowOf("send_to_designer")}
        role="designer"
        filterActive
        allowSelfAssignment
        currentUserId={userId}
        defaultUserId={dialog?.order?.designer_id || ""}
        loading={saving}
        onClose={closeDialog}
        onConfirm={send(sendToDesign, "Diseño")}
      />
      <AssignModal
        open={Boolean(windowOf("send_to_quote"))}
        order={windowOf("send_to_quote")}
        role="quote"
        filterActive
        // An order whose client brought the design goes to somebody of Caja.
        allowSelfAssignment={!(dialog?.order && isExternalDesign(dialog.order))}
        currentUserId={userId}
        defaultUserId={dialog?.order && isOrderReturned(dialog.order) ? dialog.order.quote_id || "" : ""}
        loading={saving}
        onClose={closeDialog}
        onConfirm={send(sendToQuote, "Caja")}
      />
      {passing && (
        <AssignModal
          open
          order={passing}
          title={`Pasar ${getAreaName(passing)}`}
          role={ROLE_OF_STAGE[passingStage]}
          filterActive
          withoutId={userId}
          loading={saving}
          onClose={closeDialog}
          onConfirm={pass}
        />
      )}
      {windowOf("take") && (
        <TakeWindow
          order={dialog.order}
          area={getAreaName(dialog.order)}
          holderName={names[getHolderId(dialog.order)]}
          busy={saving}
          onClose={closeDialog}
          onConfirm={(reason) => take(dialog.order, reason)}
        />
      )}
      <ProductionAssignmentModal
        open={Boolean(windowOf("route_production"))}
        order={windowOf("route_production")}
        loading={saving}
        onClose={closeDialog}
        onConfirm={sendToProduction}
      />
      {windowOf("return_to_cashier") && incomingByOrder[dialog.order.id] && (
        <ReturnToCashierWindow order={dialog.order} handoff={incomingByOrder[dialog.order.id]} busy={saving} onClose={closeDialog} onConfirm={returnToCashier} />
      )}
      {goesBack && (
        <ReturnOrderWindow
          order={goesBack}
          to={dialog.key === "return_to_sales" ? "sales" : undefined}
          minLength={SEMI_ADMIN_MIN_REASON_LENGTH}
          busy={saving}
          onClose={closeDialog}
          onConfirm={sendBack}
        />
      )}
      {windowOf("deliver") && (
        <DeliverOrderWindow
          order={dialog.order}
          picture={<HandoverStrip files={handedOver} thumbnails={thumbnails} />}
          note="Queda guardada a tu nombre, y Entrega recibe el aviso."
          busy={saving}
          onClose={closeDialog}
          onConfirm={deliver}
        />
      )}
      {windowOf("cancel") && <CancelOrderWindow order={dialog.order} minLength={SEMI_ADMIN_MIN_REASON_LENGTH} cancelling={saving} onClose={closeDialog} onCancel={cancel} />}
      <BoardToast toast={toast} aside={Boolean(openOrder)} />
    </div>
  );
}
