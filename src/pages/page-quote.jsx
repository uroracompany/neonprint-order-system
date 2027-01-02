import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import CashCountWindow from "../components/invoices/CashCountWindow";
import ArchiveOrderWindow from "../components/orders/ArchiveOrderWindow";
import LinkClientWindow from "../components/quote/LinkClientWindow";
import QuoteInvoices from "../components/quote/QuoteInvoices";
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
import { useInvoiceAddress } from "../hooks/useInvoiceAddress";
import { useInvoiceList, useListedInvoice } from "../hooks/useInvoiceList";
import { forgetKeptState } from "../hooks/useKeptState";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderAddress, useOrderPage } from "../hooks/useOrderPage";
import { useQuoteCredits } from "../hooks/useQuoteCredits";
import { useQuoteOrders } from "../hooks/useQuoteOrders";
import { useToast } from "../hooks/useToast";
import { passConfirmedOrder } from "../services/invoicesService";
import { completePayment, linkOrderClient } from "../services/quoteOrdersService";
import { archiveOrder } from "../utils/archive";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { ARCHIVE_MODULES } from "../utils/constants";
import { copyText } from "../utils/copyText";
import { INVOICE_STATUS, getRulingInvoice } from "../utils/invoiceRules";
import { INVOICE_LIST } from "../utils/invoiceView";
import { getOrderActionError, isOrderStale } from "../utils/orderStale";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { formatToday } from "../utils/serverTime";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

const LOST_INVOICE = "No se pudo abrir la factura. Puede que ya no exista.";
const LOST_ORDER = "No se pudo abrir la orden. Puede que ya no esté a tu nombre.";

export default function PageQuote() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const userId = user?.id;
  const { id: addressId } = useOrderAddress();
  // What is written in the search of the list.
  const [search, setSearch] = useState("");
  const { orders, loaded, isReady, isSearching, loading, error, names, refresh, refreshOrder, patchOrder } = useQuoteOrders(userId, { search: search.trim(), openId: addressId });
  const credits = useQuoteCredits(userId);
  const address = useCreditsAddress();
  const [invoiceFilters, setInvoiceFilters] = useState(INVOICE_LIST);
  const invoices = useInvoiceList(userId, invoiceFilters.search);
  const invoiceAddress = useInvoiceAddress();
  // The window over the list: { key, order }. `key` is the action that opened it.
  const [dialog, setDialog] = useState(null);
  const [isCounting, setIsCounting] = useState(false);
  // The order whose client is being chosen.
  const [linkingId, setLinkingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, showToast] = useToast();
  const clients = useClients(linkingId ? userId : null);
  const notif = useNotifications(userId);
  const reviews = useOrderEventReviews(userId);
  const newOrders = useNewOrderAssignments(userId, "quote");

  const closeDialog = () => setDialog(null);

  // An order is followed by its invoice (ADR 0023). Without one there are only the ones of before the invoices.
  const { all: allInvoices, ownOrderIds } = invoices;
  const invoiceByOrder = useMemo(() => Object.fromEntries(allInvoices.filter(getRulingInvoice).map((invoice) => [invoice.order_id, invoice])), [allInvoices]);
  const plainOrders = useMemo(() => {
    if (!ownOrderIds.length) return orders;
    const followed = new Set(ownOrderIds);
    return orders.filter((order) => !followed.has(order.id));
  }, [orders, ownOrderIds]);
  const reachableOrders = useMemo(() => {
    const own = new Set(orders.map((order) => order.id));
    const others = Object.values(invoiceByOrder).filter((invoice) => invoice.order && !own.has(invoice.order_id));
    return others.length ? [...orders, ...others.map((invoice) => ({ ...invoice.order, client_name: invoice.client_name }))] : orders;
  }, [invoiceByOrder, orders]);
  const creditBalances = useMemo(() => Object.fromEntries(invoices.invoices
    .filter((invoice) => invoice.status === INVOICE_STATUS.CREDIT)
    .map((invoice) => [invoice.order_id, Number(invoice.balance)])), [invoices.invoices]);

  // An order opens in its own page, over the list, with its own address.
  const { id: openId, order: openOrder, open: viewOrder, close: closeOrder } = useOrderPage({
    orders: reachableOrders,
    ready: isReady && !invoices.loading,
    onOpen: (order) => {
      if (newOrders.pendingByOrder[order.id]) void newOrders.acknowledgeOrder(order.id);
      void refreshOrder(order.id);
    },
    onMissing: () => showToast(LOST_ORDER, "error"),
  });
  const listedInvoice = useListedInvoice(invoices, invoiceAddress.id, () => {
    showToast(LOST_INVOICE, "error");
    invoiceAddress.leave();
  });
  const openInvoice = invoiceAddress.id ? listedInvoice : (openId && invoiceByOrder[openId]) || null;
  const isInvoiceOpening = Boolean(invoiceAddress.id) && !listedInvoice && !invoices.failed;
  const isOrderOpen = !openInvoice && !isInvoiceOpening && (Boolean(openOrder) || (Boolean(openId) && !error && (!isReady || invoices.loading)));
  const isOverList = Boolean(openInvoice) || isInvoiceOpening || isOrderOpen;
  const showsInvoices = !address.isOpen && !address.isOrders;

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
    void Promise.all([refresh(), credits.refresh()]);
    return true;
  };

  const savePayment = (order, status) => run({
    order,
    request: () => completePayment(order, status),
    done: "Pago guardado",
    failure: "No se pudo guardar el pago.",
  });
  const pass = (order) => run({
    order,
    request: () => passConfirmedOrder(order),
    done: "La orden pasó a Producción",
    failure: "No se pudo pasar a Producción.",
  });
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
  const copyLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Inténtalo de nuevo.", copied ? "success" : "error");
  };

  // Runs the button pressed on a card, a row or the open order (utils/quoteOrderView.js names the actions).
  const handleAction = (action, order) => {
    if (action.key === "view" || action.key === "pay") viewOrder(order);
    else if (action.key === "pass_confirmed") void pass(order);
    else if (action.key === "copy_link") void copyLink(order);
    else if (action.key === "link_client") setLinkingId(order.id);
    else setDialog({ key: action.key, order });
  };

  const refreshInvoices = () => Promise.all([invoices.refresh(), refresh(), credits.refresh()]);
  const reload = async () => {
    const answers = await refreshInvoices();
    if (answers.some((answer) => !answer)) showToast("No se pudo actualizar todo. Revisa tu conexión.", "error");
  };

  const header = {
    title: "Control de caja",
    person: profile?.name || "Control de caja",
    dateLabel: formatToday(),
    onLogout: async () => {
      await signOut();
      forgetKeptState();
      navigate("/");
    },
  };
  const listHeader = {
    ...header,
    actions: [
      { label: "Órdenes", icon: "receipt", active: showsInvoices, onClick: address.openFirst },
      ...(plainOrders.length || address.isOrders ? [{ label: "Sin factura", icon: "box", active: address.isOrders, onClick: address.openOrders }] : []),
      { label: "Créditos", icon: "clock", active: address.isOpen, onClick: address.openList },
      { label: "Cuadre", icon: "cash", onClick: () => setIsCounting(true) },
    ],
    onRefresh: reload,
  };
  const bell = (
    <BoardBell
      notif={notif}
      toasts={notif.toasts.filter((item) => !isConfirmedOnPage(item, userId))}
      orders={reachableOrders}
      onOpenOrder={(order) => viewOrder(order)}
    />
  );

  return (
    <div className="pd-root">
      <QuoteCredits
        credits={credits}
        address={address}
        userId={userId}
        orders={reachableOrders}
        balances={creditBalances}
        header={{ list: listHeader, page: header, bell }}
        covered={isOverList}
        // Its notices wait while something else is being done.
        quiet={!loaded || isOverList || Boolean(dialog || linkingId)}
        onViewOrder={viewOrder}
        onSettled={refresh}
        onMessage={showToast}
      />
      <QuoteInvoices
        list={invoices}
        filters={invoiceFilters}
        onFiltersChange={setInvoiceFilters}
        isShown={showsInvoices}
        covered={isOverList}
        open={openInvoice}
        isOpening={isInvoiceOpening}
        userId={userId}
        header={{ list: listHeader, page: header, bell }}
        newOrders={newOrders.pendingByOrder}
        onOpen={(invoice) => {
          if (newOrders.pendingByOrder[invoice.order_id]) void newOrders.acknowledgeOrder(invoice.order_id);
          invoiceAddress.open(invoice.id);
        }}
        onClose={invoiceAddress.id ? invoiceAddress.close : closeOrder}
        onSaved={refreshInvoices}
        onMessage={showToast}
      />
      {address.isOrders && (
        <BoardPage covered={isOverList} header={{ ...listHeader, notifications: !isOverList && bell }}>
          <QuoteOrders
            orders={plainOrders}
            userId={userId}
            loading={loading || invoices.loading}
            error={error}
            search={search}
            onSearchChange={setSearch}
            isSearching={isSearching}
            names={names}
            reviews={reviews.pendingByOrder}
            onRetry={refresh}
            onAction={handleAction}
            busy={saving}
          />
        </BoardPage>
      )}
      {isOrderOpen && (
        <BoardPage key={openId} header={{ ...header, notifications: bell }}>
          {openOrder ? (
            <QuoteOrderPage
              order={openOrder}
              actorId={userId}
              names={names}
              onBack={closeOrder}
              onAction={handleAction}
              onSavePayment={savePayment}
              busy={saving}
              review={reviews.pendingByOrder[openId] || null}
              onAcknowledgeReview={() => reviews.acknowledgeOrder(openId)}
              acknowledging={reviews.acknowledgingOrderId === openId}
              reviewError={reviews.acknowledgeError}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {isCounting && <CashCountWindow onClose={() => setIsCounting(false)} />}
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
      <ArchiveOrderWindow order={dialog?.order || null} loading={saving} onClose={closeDialog} onConfirm={archive} />
      <BoardToast toast={toast} aside={Boolean(openOrder || openInvoice)} />
    </div>
  );
}
