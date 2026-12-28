import { useCallback, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AdminClients from "../components/admin/AdminClients";
import AdminHome from "../components/admin/AdminHome";
import AdminMoney from "../components/admin/AdminMoney";
import AdminNav from "../components/admin/AdminNav";
import AdminOrderPage from "../components/admin/AdminOrderPage";
import AdminOrders from "../components/admin/AdminOrders";
import AdminOrderWindows from "../components/admin/AdminOrderWindows";
import AdminShop from "../components/admin/AdminShop";
import AdminTeam from "../components/admin/AdminTeam";
import GoalWindow from "../components/admin/GoalWindow";
import HatOrder from "../components/hats/HatOrder";
import LookWindow from "../components/admin/LookWindow";
import ManageWindow from "../components/admin/ManageWindow";
import MonthPicker from "../components/admin/MonthPicker";
import OrderFinder from "../components/admin/OrderFinder";
import NewOrderWindow from "../components/seller/NewOrderWindow";
import Analytics from "../components/analytics/Analytics";
import BoardToast from "../components/workbench/BoardToast";
import Segments from "../components/workbench/Segments";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import { useAdminOrders } from "../hooks/useAdminOrders";
import { useAuth } from "../hooks/useAuth";
import { useBusinessSummary } from "../hooks/useBusinessSummary";
import { useClients } from "../hooks/useClients";
import { forgetKeptState } from "../hooks/useKeptState";
import { useLatestRead } from "../hooks/useLatestRead";
import useNotifications from "../hooks/useNotifications";
import { useOrderInvoices } from "../hooks/useOrderInvoices";
import { useOrderAddress, useOrderPage } from "../hooks/useOrderPage";
import { useToast } from "../hooks/useToast";
import { editOrder, readOrderCatalog, runOrderCommand } from "../services/adminOrdersService";
import { getHats } from "../utils/adminHats";
import { AUTOMATIC_REASONS, getAdminActions, getPossibleActions } from "../utils/adminOrderActions";
import { ALL_ORDERS, findAdminOrders } from "../utils/adminOrderFilters";
import { presentAdminOrder } from "../utils/adminOrderView";
import { getAdminPart, getAdminTabFromSearch, getAdminTabSearch } from "../utils/adminTabRoute";
import { ARCHIVE_MODULES, archiveOrder, restoreOrder } from "../utils/archive";
import { addMonths, presentBusiness } from "../utils/businessSummaryView";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { copyText } from "../utils/copyText";
import { getOrderCode } from "../utils/orderStage";
import { getOrderActionError, isOrderStale } from "../utils/orderStale";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { getHolderId } from "../utils/semiAdminOrderRules";
import { formatToday } from "../utils/serverTime";
import { waitBriefly } from "../utils/waitBriefly";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

const LOST_ORDER = "No se pudo abrir la orden. Puede que ya no exista.";
const TEAM_TABS = [{ value: "users", label: "Personas", icon: "team" }, { value: "productivity", label: "Productividad", icon: "chart" }];
const NO_CATALOG = { data: null, error: null };

export default function PageAdmin() {
  const navigate = useNavigate();
  const { pathname, search: address } = useLocation();
  const { user, signOut } = useAuth();
  const userId = user?.id;
  const tab = getAdminTabFromSearch(address);
  const part = getAdminPart(tab);
  const goToTab = (next, options) => navigate({ pathname, search: getAdminTabSearch(address, next, options) });

  // The month of Inicio, null for the one of today; what the list of orders shows; and which clients are seen.
  const [month, setMonth] = useState(null);
  const [list, setList] = useState({ scope: "run", stage: "", search: "" });
  const [clientFilter, setClientFilter] = useState("all");
  // What is written in the search of the header.
  const [finder, setFinder] = useState("");
  // The window over the page: { key, order }. `key` is the action that opened it.
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, showToast] = useToast();
  const closeDialog = () => setDialog(null);

  const { id: addressId, open: openAddress } = useOrderAddress();
  const { orders, isReady, loading, isSearching, error, names, refresh, refreshOrder } = useAdminOrders(userId, { search: finder.trim() || list.search, openId: addressId });
  const invoices = useOrderInvoices(userId);
  const summary = useBusinessSummary(userId, month, part.id === "home" && !addressId);
  const notif = useNotifications(userId);
  const { clients, clientsLoading, addClient, search: searchClients } = useClients(userId);
  const recentClientIds = useMemo(() => orders.map((order) => order.client_id), [orders]);

  const { byOrder: invoiceByOrder } = invoices;
  const present = useCallback((order) => presentAdminOrder(order, { names, invoice: invoiceByOrder[order.id] || null, userId }), [invoiceByOrder, names, userId]);
  const views = useMemo(() => (loading || error ? null : orders.map(present)), [error, loading, orders, present]);
  const found = useMemo(() => (views ? findAdminOrders(views, finder.trim()) : []), [finder, views]);
  const business = useMemo(() => summary.data && presentBusiness(summary.data), [summary.data]);

  // An order opens in its own page, over the part, with its own address.
  const { id: openId, order: openOrder, open: viewOrder, close: closeOrder } = useOrderPage({
    orders,
    ready: isReady,
    onOpen: (order) => void refreshOrder(order.id),
    onMissing: () => showToast(LOST_ORDER, "error"),
  });
  const isOrderOpening = Boolean(openId) && !openOrder && !isReady && !error;
  const isOverPart = Boolean(openOrder) || isOrderOpening;
  const openVersion = openOrder?.updated_at;
  const readCatalog = useCallback(() => (openId && openVersion ? readOrderCatalog(openId) : NO_CATALOG), [openId, openVersion]);
  const catalog = useLatestRead(readCatalog, { enabled: Boolean(openOrder), name: "las acciones de la orden" });

  // Runs one step of the order and answers whether it was saved. The window that asked for it closes only then.
  const run = async ({ order, request, done, failure }) => {
    if (saving) return false;
    setSaving(true);
    const { error: stepError } = await request();
    // Who has the next step depends on both, so they change together on the screen.
    const [fresh] = (!stepError || isOrderStale(stepError)) && await waitBriefly(Promise.all([refreshOrder(order.id), invoices.refresh()])) || [];
    setSaving(false);
    if (stepError) {
      showToast(getOrderActionError(stepError, failure, "page-admin"), "error");
      // The window stays open over the newest version, so that trying again works.
      if (fresh) setDialog((current) => current && { ...current, order: fresh });
      return false;
    }
    closeDialog();
    showToast(done);
    void refresh();
    return true;
  };
  const runCommand = (order, action, { payload = {}, reason, done, failure }) => run({ order, request: () => runOrderCommand(order, action, { payload, reason }), done, failure });
  const release = (order) => runCommand(order, "resume_order", { reason: AUTOMATIC_REASONS.resume, done: "Orden liberada", failure: "No se pudo liberar la orden." });
  const archive = () => run({ order: dialog.order, request: () => archiveOrder(dialog.order, ARCHIVE_MODULES.ADMIN), done: "Orden archivada", failure: "No se pudo archivar la orden." });
  const restore = (order) => run({ order, request: () => restoreOrder(order, ARCHIVE_MODULES.ADMIN), done: "La orden volvió a tu lista", failure: "No se pudo sacar del archivo." });
  // AdminEditWindow shows what this throws.
  const saveChanges = async (order, { order_type: priority, ...changes }) => {
    const { error: saveError } = await editOrder(order, { ...changes, ...(priority ? { order_type: priority === "normal" ? "orden normal" : priority } : {}) });
    await waitBriefly(Promise.all([refreshOrder(order.id), invoices.refresh()]));
    if (saveError) throw new Error(getOrderActionError(saveError, "No se pudieron guardar los cambios.", "page-admin"));
    showToast("Cambios guardados");
  };
  const copyLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Inténtalo de nuevo.", copied ? "success" : "error");
  };

  // Runs the button pressed on a card or in the open order (utils/adminOrderActions.js names the actions).
  const handleAction = (action, order) => {
    if (action.key === "view") viewOrder(order);
    else if (action.key === "copy_link") void copyLink(order);
    else if (action.key === "invoice") goToTab("invoices", { invoice: invoiceByOrder[order.id].id });
    else if (action.key === "resume_order") void release(order);
    else if (action.key === "restore") void restore(order);
    else setDialog({ key: action.key, order });
  };
  // What the buttons of Inicio lead to: { tab, scope, stage, filter }.
  const goTo = ({ tab: next, scope = "run", stage = "", filter = "all" }) => {
    if (next === "orders") setList({ scope, stage, search: "" });
    if (next === "clients") setClientFilter(filter);
    goToTab(next);
  };
  const handleOrderCreated = async (order) => {
    closeDialog();
    void notif.refresh({ showNewToasts: true });
    const saved = await refreshOrder(order.id) || order;
    // One's own opens at once with the role of where it starts; the one of another person is already theirs.
    if (getHolderId(saved) === userId) viewOrder(saved);
    else showToast(`Orden ${getOrderCode(order)} creada para ${names[getHolderId(saved)] || "otra persona"}`, "success", { label: "Abrir la orden", onClick: () => viewOrder(saved) });
  };
  const handleGoalSaved = async (amount) => {
    await summary.refresh();
    closeDialog();
    showToast(amount ? "Meta guardada" : "Este mes ya no tiene meta");
  };
  const createOrder = (client = null) => setDialog({ key: "create", client });

  const person = user?.user_metadata?.display_name || user?.displayName || user?.email?.split("@")[0] || "Administrador";
  const clientFields = { userId, clients, clientsLoading, recentClientIds, onClientSearch: searchClients, onClientSaved: addClient };
  const pickerFields = { userId, clients, loading: clientsLoading, recentClientIds, onSearch: searchClients, onClientSaved: addClient };
  const header = {
    title: "Administración",
    person,
    dateLabel: formatToday(),
    finder: (
      <OrderFinder
        search={finder}
        onSearchChange={setFinder}
        found={found}
        isSearching={isSearching}
        onLook={(view) => setDialog({ key: "look", order: view.order })}
        onSeeAll={() => {
          setList({ ...ALL_ORDERS, search: finder.trim() });
          goToTab("orders");
        }}
      />
    ),
    actions: [{ label: "Nueva orden", icon: "plus", primary: true, onClick: () => createOrder() }],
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
      onOpenCredit={() => goToTab("credits")}
    />
  );
  const shared = { userId, onMessage: showToast };
  // The open order: worked with the role of its stage or, when nobody works it, to read and to free it. The invoice says which.
  const openPage = openOrder && invoices.loaded ? { view: present(openOrder), names, invoice: invoiceByOrder[openId] || null, can: getPossibleActions(catalog.data), busy: saving } : null;
  const hats = openPage && getHats(openOrder, openPage.invoice);
  const retryOrder = () => { void refreshOrder(openId); void catalog.refresh(); };
  // The search may not find it any more, as it is cleared when one is chosen.
  const looked = dialog?.key === "look" ? orders.find((order) => order.id === dialog.order.id) || dialog.order : null;

  return (
    <div className="pd-root">
      <BoardPage covered={isOverPart} header={{ ...header, notifications: !isOverPart && bell }}>
        <div className="ad-page">
          <AdminNav active={part.id} onChange={goToTab}>
            {part.id === "home" && (
              <MonthPicker title={business?.title || ""} canGoBack={Boolean(business?.canGoBack)} canGoOn={Boolean(business && !business.isNow)} onMove={(step) => setMonth(addMonths(business.month, step))} />
            )}
            {part.id === "team" && <Segments label="Ver del equipo" options={TEAM_TABS} value={tab} onChange={goToTab} />}
          </AdminNav>
          {part.id === "home" && (
            <AdminHome
              business={business}
              failed={summary.failed}
              views={views}
              isReading={summary.isReading && business?.month !== month && Boolean(month)}
              onRetry={summary.refresh}
              onMonth={setMonth}
              onGoal={() => setDialog({ key: "goal" })}
              onGo={goTo}
            />
          )}
          {part.id === "orders" && <AdminOrders views={views} error={error} list={list} onListChange={setList} isSearching={isSearching} userId={userId} onRetry={refresh} onAction={handleAction} />}
          {part.id === "clients" && <AdminClients {...shared} filter={clientFilter} onFilterChange={setClientFilter} onCreateOrder={createOrder} onOpenOrder={openAddress} />}
          {part.id === "money" && <AdminMoney {...shared} tab={tab} onTab={goToTab} onOpenOrder={openAddress} />}
          {part.id === "team" && <AdminTeam {...shared} tab={tab} onTab={goToTab} />}
          {part.id === "shop" && <AdminShop {...shared} tab={tab} onTab={goToTab} />}
          {part.id === "analytics" && <Analytics onGo={goTo} onMessage={showToast} />}
        </div>
      </BoardPage>
      {isOverPart && (hats ? (
        <HatOrder
          key={openId}
          {...openPage}
          hats={hats}
          user={{ id: userId, name: person }}
          invoicesOn={invoices.enabled}
          clientFields={pickerFields}
          header={header}
          bell={bell}
          run={run}
          onManage={(action) => setDialog({ key: action.key, order: openOrder })}
          onAction={handleAction}
          onSaveChanges={saveChanges}
          onBack={closeOrder}
          onRefresh={refreshOrder}
          onChanged={invoices.refresh}
          onMessage={showToast}
        />
      ) : (
        <BoardPage key={openId} header={{ ...header, notifications: bell }}>
          {openPage ? (
            <AdminOrderPage {...openPage} catalog={catalog.data} catalogFailed={catalog.failed} onRetry={retryOrder} onBack={closeOrder} onAction={handleAction} />
          ) : <OrderPageLoading />}
        </BoardPage>
      ))}
      {dialog?.key === "manage" && openPage && (
        <ManageWindow
          view={openPage.view}
          actions={getAdminActions(openPage.view, { catalog: catalog.data, invoice: openPage.invoice })}
          failed={catalog.failed}
          busy={saving}
          onRetry={retryOrder}
          onAction={(action) => handleAction(action, openOrder)}
          onClose={closeDialog}
        />
      )}
      {looked && <LookWindow view={present(looked)} invoice={invoiceByOrder[looked.id] || null} onOpen={(order) => { closeDialog(); viewOrder(order); }} onClose={closeDialog} />}
      {dialog?.key === "goal" && <GoalWindow summary={summary.data} business={business} onSaved={handleGoalSaved} onClose={closeDialog} />}
      {dialog?.key === "create" && <NewOrderWindow {...clientFields} isAdmin initialClient={dialog.client} onClose={closeDialog} onCreated={handleOrderCreated} />}
      {dialog?.order && !["look", "manage"].includes(dialog.key) && (
        <AdminOrderWindows
          dialog={dialog}
          catalog={catalog.data}
          busy={saving}
          userId={userId}
          onCommand={(action, options) => runCommand(dialog.order, action, options)}
          onDialog={setDialog}
          onClose={closeDialog}
          onArchive={archive}
        />
      )}
      <BoardToast toast={toast} aside={Boolean(openOrder)} />
    </div>
  );
}
