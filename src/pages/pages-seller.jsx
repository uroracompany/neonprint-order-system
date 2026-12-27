import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { supabase } from "../../supabaseClient";
import { useNavigate } from "react-router-dom";
import { useOrderAddress } from "../hooks/useOrderPage";
import "../css-components/page-seller.css";
import ArchiveOrderWindow from "../components/orders/ArchiveOrderWindow";
import { AssignModal } from "../components/ui/AssignModal";
import { useAuth } from "../hooks/useAuth";
import { useBoardLayout } from "../hooks/useBoardLayout";
import { useClients } from "../hooks/useClients";
import { useToast } from "../hooks/useToast";
import { useInvoiceAddress } from "../hooks/useInvoiceAddress";
import { useInvoicePage } from "../hooks/useInvoicePage";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderInvoices } from "../hooks/useOrderInvoices";
import { useOrderPriority } from "../hooks/useOrderPriority";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import { applyOrdersSnapshot, mergeOrder } from "../utils/orderRealtime";
import { getOrderActionError, isOrderStale } from "../utils/orderStale";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import OrderInvoice from "../components/invoices/OrderInvoice";
import ProductionAssignmentModal from "../components/orders/ProductionAssignmentModal";
import { adminApiFetch } from "../utils/adminApi";
import ReturnToCashierWindow from "../components/orders/ReturnToCashierWindow";
import "../css-components/page-designer.css";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import { toUserMessage } from "../utils/userFacingError";
import SellerOrders from "../components/seller/SellerOrders";
import CancelOrderWindow from "../components/seller/CancelOrderWindow";
import ClientWindow from "../components/workbench/orderforms/ClientWindow";
import EditOrderWindow from "../components/seller/EditOrderWindow";
import NewOrderWindow from "../components/seller/NewOrderWindow";
import SellerOrderPage from "../components/seller/SellerOrderPage";
import SendToDesignWindow from "../components/seller/SendToDesignWindow";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import BoardToast from "../components/workbench/BoardToast";
import { getOrderCode, isOrderReturned } from "../utils/orderStage";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { copyText } from "../utils/copyText";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { getFirstName } from "../utils/orderPresentation";
import { SELLER_FILTER_DEFAULTS, getSellerPageOptions } from "../utils/sellerOrderFilters";
import {
  canCancelOrder,
  canSellerArchiveOrder,
} from "../utils/sellerOrderRules";
import { formatToday } from "../utils/serverTime";
import { forgetReader, startReading } from "../utils/freshness";

const SELLER_HIDDEN_NOTIFICATION_EVENTS = new Set([
  "admin_edited_order",
  "designer_assigned",
  "quote_assigned",
]);

// How long the order just created stays green.
const CREATED_MARK_MS = 8000;
const EMPTY_SELLER_SUMMARY = {
  todayOrders: 0,
  pending: 0,
  inDesign: 0,
  inQuote: 0,
  inProduction: 0,
  inTermination: 0,
  completed: 0,
  returned: 0,
  active: 0,
  unarchived: 0,
};

const isSellerVisibleNotification = (notification) => {
  const eventKind = notification?.metadata?.event_kind;
  return !SELLER_HIDDEN_NOTIFICATION_EVENTS.has(eventKind);
};

// â”€â”€â”€ ARCHIVAR ORDEN VENTANA DE CONFIRMACION â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// â”€â”€â”€ MAIN PAGE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export default function PageSeller() {
  const navigate = useNavigate();
  const { user: authUser, signOut } = useAuth();
  const actor = useMemo(() => ({ actorId: authUser?.id }), [authUser?.id]);
  const [orders, setOrders] = useState([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sellerSummary, setSellerSummary] = useState(EMPTY_SELLER_SUMMARY);
  const [ordersError, setOrdersError] = useState(null);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filters, setFilters] = useState(SELLER_FILTER_DEFAULTS);
  const [showCreate, setShowCreate] = useState(false);
  const [showNewClientModal, setShowNewClientModal] = useState(false);
  // The client a new order starts with, when it comes from "Agregar cliente".
  const [newOrderClient, setNewOrderClient] = useState(null);
  // An order opens in its own page, over the list, with its own address. The last version known of it is kept here; the list
  // comes in pages, so the order may not be in it.
  const { id: openId, open: openAddress, close: closeOrder, leave: leaveOrder } = useOrderAddress();
  const [knownOrder, setSelectedOrder] = useState(null);
  // The invoice of an order opens over it, or over the list.
  const { id: invoiceOrderId } = useInvoiceAddress();
  const wantedId = openId || invoiceOrderId;
  const selectedOrder = wantedId && knownOrder?.id === wantedId ? knownOrder : null;
  const [loadingDetailId, setLoadingDetailId] = useState(null);
  const [sellerProductionOrder, setSellerProductionOrder] = useState(null);
  const [sellerProductionSaving, setSellerProductionSaving] = useState(false);
  const [orderToEdit, setOrderToEdit] = useState(null);
  const { clients, clientsLoading, addClient, search: searchClients } = useClients(authUser?.id);
  const [user, setUser] = useState(null);
  const [cancelingOrder, setCancelingOrder] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [archivingOrder, setArchivingOrder] = useState(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [sendingToDesigner, setSendingToDesigner] = useState(null);
  const [sendingToQuotation, setSendingToQuotation] = useState(null);
  const [sendingLoading, setSendingLoading] = useState(false);
  const [returningToCashier, setReturningToCashier] = useState(null);
  const [returningToCashierLoading, setReturningToCashierLoading] = useState(false);
  const [toast, showToast] = useToast();
  // The order just created stays green in the list for a moment, so that it is easy to find.
  const [createdId, setCreatedId] = useState(null);
  useEffect(() => {
    if (!createdId) return undefined;
    const timer = setTimeout(() => setCreatedId(null), CREATED_MARK_MS);
    return () => clearTimeout(timer);
  }, [createdId]);
  const ordersRequestIdRef = useRef(0);
  const visibleOrdersLoadIdRef = useRef(0);
  const visibleOrdersLoadingRef = useRef(false);
  const pendingSellerRealtimeChangesRef = useRef(new Map());
  const sellerRealtimeDrainRef = useRef(null);
  const notif = useNotifications(user?.id);
  const newOrders = useNewOrderAssignments(user?.id, "sales");
  const orderReviews = useOrderEventReviews(user?.id);
  const orderReturns = useOrderReturnHandoffs(user?.id);
  const invoices = useOrderInvoices(user?.id);
  const invoicePage = useInvoicePage({ findOrder: () => selectedOrder, ready: Boolean(selectedOrder), invoices, actorId: authUser?.id });
  const isInvoiceOpen = Boolean(invoicePage.order) || invoicePage.isOpening;
  const pendingOrderReviews = orderReviews.pendingByOrder;
  const selectedOrderReview = selectedOrder ? pendingOrderReviews[selectedOrder.id] || null : null;
  const runSellerOrderAction = useCallback(async (action, payload = {}) => {
    const { response, result } = await adminApiFetch("/api/seller-orders", {
      action,
      ...payload,
    });

    if (!response.ok) {
      throw new Error(result?.error || "No se pudo completar la acción.");
    }

    return result;
  }, []);

  // An order as it is now, in the list and in its page, without waiting for their next reading.
  const showOrder = useCallback((order) => {
    if (!order?.id) return;
    const merge = (current) => (current?.id === order.id ? mergeOrder(current, order) : current);
    setOrders((current) => current.map(merge));
    setSelectedOrder(merge);
  }, []);

  // Someone changed the order first: this brings its new version, or null.
  const readNewVersion = useCallback(async (orderId) => {
    try {
      const { order } = await runSellerOrderAction("detail", { order_id: orderId });
      showOrder(order);
      return order;
    } catch (error) {
      console.warn("No se pudo leer la versión nueva de la orden:", error?.message || error);
      return null;
    }
  }, [runSellerOrderAction, showOrder]);

  // Says why an action on an order failed. Its window gets the new version if there is one, so that trying again works.
  const reportOrderError = useCallback(async (error, fallback, { orderId, setWindowOrder }) => {
    showToast(getOrderActionError(error, fallback, "pages-seller"), "error");
    const order = isOrderStale(error) && await readNewVersion(orderId);
    if (order) setWindowOrder((current) => (current?.id === orderId ? mergeOrder(current, order) : current));
  }, [readNewVersion, showToast]);

  const changePriority = useOrderPriority({ onSaved: showOrder, onMessage: showToast });

  const { page, setPage, viewMode, changeViewMode, cardColumns, changeCardColumns, pageOptions, isPageSizeKnown } = useBoardLayout(
    "seller-orders",
    authUser?.id,
    (layout) => getSellerPageOptions({ ...layout, search: debouncedSearch, filters })
  );
  const { pageSize, reserveFirstSlot } = pageOptions;
  const fetchOrders = useCallback(async ({
    nextPage = page,
    silent = false,
  } = {}) => {
    if (!authUser?.id) {
      setOrders([]);
      setOrdersTotal(0);
      setTotalPages(1);
      setSellerSummary(EMPTY_SELLER_SUMMARY);
      setOrdersError(null);
      setOrdersLoaded(false);
      visibleOrdersLoadingRef.current = false;
      setLoading(false);
      return false;
    }

    const requestId = ordersRequestIdRef.current + 1;
    ordersRequestIdRef.current = requestId;
    const isVisibleLoad = !silent;
    const visibleLoadId = isVisibleLoad ? visibleOrdersLoadIdRef.current + 1 : null;
    if (isVisibleLoad) {
      visibleOrdersLoadIdRef.current = visibleLoadId;
      visibleOrdersLoadingRef.current = true;
      setLoading(true);
    }

    const endReading = startReading(ordersRequestIdRef);
    let wasRead = true;
    try {
      const isReturnedFilter = filters.archive === "returned";
      const result = await runSellerOrderAction("list", {
        page: nextPage,
        pageSize,
        reserveFirstSlot,
        search: debouncedSearch,
        status: filters.status,
        paymentStatus: filters.payment,
        clientId: filters.client,
        archive: isReturnedFilter ? "all" : filters.archive,
        returned: isReturnedFilter,
        dateFilter: filters.date,
        delivery: filters.delivery,
        includeDashboard: false,
      });

      if (requestId !== ordersRequestIdRef.current) return true;
      setOrdersError(null);
      setOrdersLoaded(true);

      const nextOrders = Array.isArray(result?.orders) ? result.orders : [];
      const resolvedTotalPages = Math.max(Number(result?.totalPages) || 1, 1);

      applyOrdersSnapshot({
        orders: nextOrders,
        setOrders,
        setSelectedOrder,
        preserveMissingOpenOrders: silent,
      });
      setOrdersTotal(Number(result?.total) || 0);
      setTotalPages(resolvedTotalPages);
      if (Object.prototype.hasOwnProperty.call(result || {}, "summary")) {
        setSellerSummary({ ...EMPTY_SELLER_SUMMARY, ...(result.summary || {}) });
      }
      if (Number(result?.page) && Number(result.page) !== page) setPage(Number(result.page));
    } catch (error) {
      if (requestId !== ordersRequestIdRef.current) return true;
      wasRead = false;
      if (silent) {
        console.warn("No se pudo refrescar ordenes en segundo plano:", error?.message || error);
      } else {
        setOrdersError(toUserMessage(error, "No se pudieron cargar las ordenes", { context: "pages-seller" }).message);
      }
    } finally {
      endReading(wasRead);
      if (isVisibleLoad && visibleLoadId === visibleOrdersLoadIdRef.current) {
        visibleOrdersLoadingRef.current = false;
        setLoading(false);
        if (pendingSellerRealtimeChangesRef.current.size && sellerRealtimeDrainRef.current) {
          const queuedChanges = [...pendingSellerRealtimeChangesRef.current.values()];
          pendingSellerRealtimeChangesRef.current.clear();
          queueMicrotask(() => sellerRealtimeDrainRef.current?.({ changes: queuedChanges }));
        }
      }
    }
    return wasRead;
  }, [
    authUser?.id,
    debouncedSearch,
    filters,
    page,
    pageSize,
    reserveFirstSlot,
    runSellerOrderAction,
    setPage,
  ]);

  // Carga inicial + listener de sesiÃ³n
  useEffect(() => {
    if (!authUser) {
      setUser(null);
      setOrders([]);
      setOrdersTotal(0);
      setTotalPages(1);
      setSellerSummary(EMPTY_SELLER_SUMMARY);
      setOrdersError(null);
      setOrdersLoaded(false);
      return;
    }

    const displayName =
      authUser.user_metadata?.display_name ||
      authUser.user_metadata?.full_name ||
      authUser.user_metadata?.name ||
      authUser.user_metadata?.first_name ||
      authUser.email?.split("@")[0];

    setUser({ ...authUser, displayName });
  }, [authUser]);

  // Searching or filtering always starts again from page 1.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [search, setPage]);

  const changeFilters = useCallback((patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }, [setPage]);

  const clearFilters = useCallback(() => {
    setSearch("");
    setDebouncedSearch("");
    changeFilters(SELLER_FILTER_DEFAULTS);
  }, [changeFilters]);

  const changeSearch = useCallback((value) => {
    setSearch(value);
    // Emptying the field shows the list at once.
    if (!value) {
      setDebouncedSearch("");
      setPage(1);
    }
  }, [setPage]);

  useEffect(() => {
    if (isPageSizeKnown) fetchOrders({ nextPage: page });
  }, [fetchOrders, isPageSizeKnown, page]);

  // SincronizaciÃ³n en tiempo real + refresco al volver a la pÃ¡gina
  const sellerUserId = user?.id;
  useEffect(() => () => forgetReader(ordersRequestIdRef), []);
  const refreshSellerOrdersSilently = useCallback(async ({ changes = [] } = {}) => {
    if (!sellerUserId) return true;
    if (visibleOrdersLoadingRef.current) {
      changes.forEach((change) => pendingSellerRealtimeChangesRef.current.set(change.id || "*", change));
      return true;
    }
    // Without an answer, useOrdersRealtimeSync asks again.
    if (!await fetchOrders({ nextPage: page, silent: true })) return false;
    const openOrderId = selectedOrder?.id;
    if (!openOrderId || !changes.some((change) => !change.id || change.id === openOrderId)) return true;

    try {
      const result = await runSellerOrderAction("detail", { order_id: openOrderId });
      if (result?.order) showOrder(result.order);
      return true;
    } catch (error) {
      console.warn("No se pudo refrescar el detalle tras un cambio:", error?.message || error);
      return false;
    }
  }, [fetchOrders, page, runSellerOrderAction, selectedOrder?.id, sellerUserId, showOrder]);

  useEffect(() => {
    sellerRealtimeDrainRef.current = refreshSellerOrdersSilently;
    return () => {
      sellerRealtimeDrainRef.current = null;
    };
  }, [refreshSellerOrdersSilently]);

  useEffect(() => {
    pendingSellerRealtimeChangesRef.current.clear();
    return () => pendingSellerRealtimeChangesRef.current.clear();
  }, [sellerUserId]);

  useOrdersRealtimeSync({
    userId: sellerUserId,
    scope: "seller",
    refreshOrders: refreshSellerOrdersSilently,
  });

  const handleLogout = async () => { await signOut(); navigate("/"); };

  const openNewOrder = useCallback((client = null) => {
    setShowNewClientModal(false);
    setNewOrderClient(client);
    setShowCreate(true);
  }, []);

  const handleNewClientCreated = (client, { reusedExisting = false } = {}) => {
    addClient(client);
    setShowNewClientModal(false);
    showToast(
      reusedExisting ? `${client.name} ya estaba en tus clientes` : `${client.name} quedó guardado`,
      "success",
      { label: "Crear su orden", onClick: () => openNewOrder(client) },
    );
  };

  // â”€â”€ Funcion para cancelar orden â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleCancelOrder = (order) => {
    if (!canCancelOrder(order, actor)) {
      showToast("La orden no está disponible para cancelar.", "error");
      return;
    }
    setCancelingOrder(order);
  };

  const handleConfirmCancel = async (reason) => {
    setCancelLoading(true);
    try {
      const result = await runSellerOrderAction("cancel", {
        order_id: cancelingOrder.id,
        reason,
        expected_updated_at: cancelingOrder.updated_at,
      });

      setCancelingOrder(null);
      showToast(`Orden ${getOrderCode(cancelingOrder)} cancelada`);
      showOrder(result?.order);
      void Promise.all([fetchOrders({ nextPage: page, silent: true }), notif.refresh({ showNewToasts: true })]);
    } catch (error) {
      await reportOrderError(error, "Error al cancelar la orden", { orderId: cancelingOrder.id, setWindowOrder: setCancelingOrder });
    } finally {
      setCancelLoading(false);
    }
  };

  // â”€â”€ Ver detalles de orden â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const latestRef = useRef({});
  useEffect(() => {
    latestRef.current = { wantedId, selectedOrder, leaveOrder };
  });
  const loadOpenOrder = useCallback(async (orderId) => {
    setLoadingDetailId(orderId);
    try {
      const result = await runSellerOrderAction("detail", { order_id: orderId });
      if (!result?.order) throw new Error("ORDER_NOT_FOUND");
      if (latestRef.current.wantedId === orderId) setSelectedOrder((current) => mergeOrder(current, result.order));
    } catch (error) {
      const { wantedId: currentId, selectedOrder: shown, leaveOrder: leave } = latestRef.current;
      if (currentId !== orderId) return;
      showToast(toUserMessage(error, shown ? "No se pudo cargar el detalle de la orden" : "No se pudo abrir la orden. Puede que ya no esté en tu lista.", { context: "pages-seller" }).message, "error");
      if (!shown) leave();
    } finally {
      setLoadingDetailId((current) => current === orderId ? null : current);
    }
  }, [runSellerOrderAction, showToast]);

  // Also when the address brings it: a notification, a reload or the buttons of the browser.
  useEffect(() => {
    if (wantedId && sellerUserId) void loadOpenOrder(wantedId);
  }, [loadOpenOrder, sellerUserId, wantedId]);

  // Opening an order that Administración gave them is seeing it.
  const { acknowledgeOrder: acknowledgeNewOrder } = newOrders;
  const isNewOpen = Boolean(openId && newOrders.pendingByOrder[openId]);
  useEffect(() => {
    if (isNewOpen) void acknowledgeNewOrder(openId);
  }, [acknowledgeNewOrder, isNewOpen, openId]);

  // It opens at once with what the list knows; its files arrive right after.
  const handleViewOrder = (order) => {
    if (!order?.id) return;
    if (order.id === createdId) setCreatedId(null);
    if (order.id === openId) {
      void loadOpenOrder(openId);
      return;
    }
    // A notification may only bring the id.
    if (order.status) setSelectedOrder((current) => mergeOrder(current, order));
    setLoadingDetailId(order.id);
    openAddress(order.id);
  };

  const handleOpenInvoice = (order) => {
    setSelectedOrder((current) => mergeOrder(current, order));
    invoicePage.open(order);
  };

  const handleOpenSellerProductionAssignment = useCallback(async (orderOverride = null) => {
    const sourceOrder = orderOverride || selectedOrder;
    if (!sourceOrder?.id || sellerProductionSaving) return;

    // Montar el diálogo con la fila disponible evita que una consulta lenta de
    // detalle deje al usuario sin feedback. La respuesta completa se incorpora
    // después, conservando el contexto del mismo pedido.
    setSellerProductionOrder(sourceOrder);
    try {
      const detail = await runSellerOrderAction("detail", { order_id: sourceOrder.id });
      if (detail?.order) {
        setSellerProductionOrder((current) => (
          current?.id === sourceOrder.id ? { ...current, ...detail.order } : current
        ));
      }
    } catch (error) {
      setSellerProductionOrder(null);
      showToast(toUserMessage(error, "No se pudo preparar el envío a Producción.", { context: "pages-seller" }).message, "error");
    }
  }, [runSellerOrderAction, selectedOrder, sellerProductionSaving, showToast]);

  const handleConfirmSellerProductionAssignment = useCallback(async (assignments) => {
    if (!sellerProductionOrder?.id || sellerProductionSaving) return;
    setSellerProductionSaving(true);
    try {
      const result = await runSellerOrderAction("seller_route_production", {
        order_id: sellerProductionOrder.id,
        area_assignments: assignments,
        expected_updated_at: sellerProductionOrder.updated_at,
      });
      if (result?.order) {
        showOrder(result.order);
        setSellerProductionOrder(null);
        void fetchOrders({ nextPage: page, silent: true });
      }
    } catch (error) {
      await reportOrderError(error, "No se pudo enviar la orden a Producción.", { orderId: sellerProductionOrder.id, setWindowOrder: setSellerProductionOrder });
    } finally {
      setSellerProductionSaving(false);
    }
  }, [fetchOrders, page, reportOrderError, runSellerOrderAction, sellerProductionOrder, sellerProductionSaving, showOrder]);

  const handleCopyTrackingLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Inténtalo de nuevo.", copied ? "success" : "error");
  };

  // Runs the button pressed on a card, a row or the open order (utils/sellerOrderView.js names the actions).
  const handleOrderAction = (action, order) => {
    const run = {
      view: handleViewOrder,
      copy_link: handleCopyTrackingLink,
      edit: setOrderToEdit,
      archive: handleArchiveOrder,
      cancel: handleCancelOrder,
      priority: changePriority,
      send_to_designer: setSendingToDesigner,
      send_to_quote: setSendingToQuotation,
      invoice: handleOpenInvoice,
      return_to_cashier: () => setReturningToCashier(orderReturns.incomingByOrder[order.id] || null),
      route_production: handleOpenSellerProductionAssignment,
    }[action.key];
    run?.(order);
  };

  // â”€â”€ Enviar a CotizaciÃ³n (DiseÃ±o Externo) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleConfirmSendToQuotation = async (quoteUserId) => {
    if (!sendingToQuotation) return;

    setSendingLoading(true);

    try {
      const result = await runSellerOrderAction("send_to_quote", {
        order_id: sendingToQuotation.id,
        quote_user_id: quoteUserId,
        expected_updated_at: sendingToQuotation.updated_at,
      });

      setSendingToQuotation(null);
      showOrder(result?.order);
      if (sendingToQuotation.id === openId) void loadOpenOrder(openId);
      showToast("Enviada a Caja");
      void Promise.all([fetchOrders({ nextPage: page, silent: true }), notif.refresh({ showNewToasts: true })]);
    } catch (error) {
      await reportOrderError(error, "Error al enviar a caja", { orderId: sendingToQuotation.id, setWindowOrder: setSendingToQuotation });
    } finally {
      setSendingLoading(false);
    }
  };

  const handleReturnToCashier = async (correctionNote) => {
    if (!returningToCashier) return;
    setReturningToCashierLoading(true);
    const { error } = await supabase.rpc("return_order_to_cashier", {
      p_handoff_id: returningToCashier.id,
      p_correction_note: correctionNote,
    });
    setReturningToCashierLoading(false);
    if (error) {
      showToast(toUserMessage(error, "No se pudo regresar la orden a Caja", { context: "pages-seller" }).message, "error");
      return;
    }
    setReturningToCashier(null);
    if (openId) void loadOpenOrder(openId);
    void Promise.all([
      fetchOrders({ nextPage: page, silent: true }),
      orderReturns.refresh(),
      notif.refresh({ showNewToasts: true }),
    ]);
  };

  // Shared by a card, the window of a new order and the open order. Resolves to true when it was sent.
  const sendOrderToDesigner = async (order, designer) => {
    const isOpen = selectedOrder?.id === order.id;
    setSendingLoading(true);

    try {
      const result = await runSellerOrderAction("send_to_designer", {
        order_id: order.id,
        designer_id: designer.id,
        expected_updated_at: order.updated_at,
      });
      const sentOrder = result?.order || order;

      setSendingToDesigner(null);
      showOrder(result?.order);
      showToast(
        `Enviada a ${getFirstName(designer.name)}`,
        "success",
        isOpen ? null : { label: "Ver orden", onClick: () => handleViewOrder(sentOrder) },
      );
      void fetchOrders({ nextPage: page, silent: true });
      void notif.refresh({ showNewToasts: true });
      return true;
    } catch (err) {
      console.error("Error inesperado:", err);
      await reportOrderError(err, "No se pudo enviar la orden a Diseño.", { orderId: order.id, setWindowOrder: setSendingToDesigner });
      return false;
    } finally {
      setSendingLoading(false);
    }
  };

  const handleOrderCreated = (order) => {
    setShowCreate(false);
    // It stays in Pendientes: many orders are registered now and sent later. Without `updated_at` the server takes the current one.
    showToast(`Orden ${getOrderCode(order)} creada`, "success", {
      label: "Enviar a Diseño",
      onClick: () => setSendingToDesigner({ ...order, updated_at: undefined }),
    });
    setCreatedId(order.id);
    // From the first page it comes in without hiding the list.
    void fetchOrders({ nextPage: 1, silent: page === 1 });
    void notif.refresh({ showNewToasts: true });
  };

  const handleOrderUpdated = useCallback(async (updatedOrder) => {
    const orderId = updatedOrder?.id;
    if (!orderId) return;

    // The confirmed change shows at once; the whole order comes right after.
    showOrder(updatedOrder);

    try {
      const result = await runSellerOrderAction("detail", { order_id: orderId });
      showOrder(result?.order);
    } catch (error) {
      console.warn("No se pudo recargar el detalle actualizado de la orden:", error?.message || error);
    }

    await fetchOrders({ nextPage: page, silent: true });
  }, [fetchOrders, page, runSellerOrderAction, showOrder]);

  const handleSaveEditedOrder = async (order, changes) => {
    let result;
    try {
      result = await runSellerOrderAction("update", { order_id: order.id, expected_updated_at: order.updated_at, changes });
    } catch (error) {
      // Its window says it; the next try goes over the new version.
      if (isOrderStale(error)) setOrderToEdit(await readNewVersion(order.id) || order);
      throw error;
    }
    setOrderToEdit(null);
    showToast(`Cambios guardados en la orden ${getOrderCode(order)}`);
    void handleOrderUpdated(result?.order || order);
  };

  // â”€â”€ Funcion para archivar orden â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleArchiveOrder = (order) => {
    if (!canSellerArchiveOrder(order, actor)) return;
    setArchivingOrder(order);
  };
 
  // Funcion por si el usuario confirma el archivado
  const handleConfirmArchiveOrder = async () => {
    if (!archivingOrder) return;

    setArchiveLoading(true);
    try {
      const result = await runSellerOrderAction("archive", {
        order_id: archivingOrder.id,
        expected_updated_at: archivingOrder.updated_at,
      });
      showOrder(result?.order);
      setArchivingOrder(null);
      void fetchOrders({ nextPage: page, silent: true });
    } catch (error) {
      await reportOrderError(error, "Error al archivar la orden", { orderId: archivingOrder.id, setWindowOrder: setArchivingOrder });
    } finally {
      setArchiveLoading(false);
    }
  };

  // â”€â”€ Metrics Values â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const visibleSellerNotifications = useMemo(
    () => notif.notifications.filter(isSellerVisibleNotification),
    [notif.notifications]
  );

  const visibleSellerToasts = useMemo(
    () => notif.toasts.filter((toast) => isSellerVisibleNotification(toast) && !isConfirmedOnPage(toast, sellerUserId)),
    [notif.toasts, sellerUserId]
  );

  const visibleSellerUnreadCount = useMemo(
    () => visibleSellerNotifications.filter((notification) => !notification.is_read && !notification.is_archived).length,
    [visibleSellerNotifications]
  );

  // The list goes from the newest to the oldest, so its first clients are the latest ones served.
  const recentClientIds = useMemo(() => orders.map((order) => order.client_id), [orders]);
  const sellerDisplayName = user?.displayName || user?.email?.split("@")[0] || "Vendedor";
  const sellerTodayLabel = formatToday();
  const header = {
    title: "Ventas",
    person: sellerDisplayName,
    dateLabel: sellerTodayLabel,
    actions: [
      { label: "Nueva orden", icon: "plus", primary: true, onClick: () => openNewOrder() },
      { label: "Agregar cliente", icon: "user", onClick: () => setShowNewClientModal(true) },
    ],
    onLogout: handleLogout,
  };
  const bell = (
    <BoardBell
      notif={notif}
      notifications={visibleSellerNotifications}
      unreadCount={visibleSellerUnreadCount}
      toasts={visibleSellerToasts}
      onOpenOrderId={(orderId) => handleViewOrder(orders.find((order) => order.id === orderId) || { id: orderId })}
    />
  );

  return (
    // Stage 1B of plan 20261216-seller-semiadmin-admin-modules: Sales uses the Designer's page frame instead of the
    // sidebar layout, with the shared order board and its header inside.
    <div className="pd-root ps-seller-workbench">
      <BoardPage
        covered={Boolean(wantedId)}
        header={{ ...header, onRefresh: () => fetchOrders({ nextPage: page }), notifications: !wantedId && bell }}
      >
        <SellerOrders
          orders={orders}
          invoices={invoices}
          total={ordersTotal}
          page={page}
          totalPages={totalPages}
          summary={sellerSummary}
          loaded={ordersLoaded}
          loading={loading || (!ordersLoaded && !ordersError)}
          error={ordersError}
          search={search}
          appliedSearch={debouncedSearch}
          onSearchChange={changeSearch}
          filters={filters}
          onFiltersChange={changeFilters}
          onClear={clearFilters}
          viewMode={viewMode}
          onViewModeChange={changeViewMode}
          cardColumns={cardColumns}
          onCardColumnsChange={changeCardColumns}
          onPageChange={setPage}
          onRetry={() => fetchOrders({ nextPage: page })}
          onCreate={() => openNewOrder()}
          onAction={handleOrderAction}
          clients={clients}
          reviews={pendingOrderReviews}
          newOrders={newOrders.pendingByOrder}
          createdId={createdId}
          actor={actor}
          busy={sendingLoading}
        />
      </BoardPage>

      {showCreate && (
        <NewOrderWindow
          onClose={() => setShowCreate(false)}
          onCreated={handleOrderCreated}
          userId={authUser?.id}
          initialClient={newOrderClient}
          clients={clients}
          clientsLoading={clientsLoading}
          recentClientIds={recentClientIds}
          onClientSearch={searchClients}
          onClientSaved={addClient}
        />
      )}
      {showNewClientModal && (
        <ClientWindow
          onClose={() => setShowNewClientModal(false)}
          onDone={handleNewClientCreated}
          onCreateOrder={openNewOrder}
          userId={authUser?.id}
        />
      )}
      {sendingToDesigner && (
        <SendToDesignWindow
          order={sendingToDesigner}
          onClose={() => setSendingToDesigner(null)}
          onSend={(designer) => sendOrderToDesigner(sendingToDesigner, designer)}
          sending={sendingLoading}
        />
      )}
      {openId && (
        <BoardPage
          // Its windows are next to it with the id of the order as key too.
          key={`page-${openId}`}
          covered={isInvoiceOpen}
          header={{
            ...header,
            onRefresh: () => {
              void loadOpenOrder(openId);
              void fetchOrders({ nextPage: page });
            },
            notifications: !isInvoiceOpen && bell,
          }}
        >
          {selectedOrder ? (
            <SellerOrderPage
              order={selectedOrder}
              loading={loadingDetailId === openId && !Array.isArray(selectedOrder.order_production_files)}
              actor={actor}
              onBack={closeOrder}
              onAction={handleOrderAction}
              onRetry={() => loadOpenOrder(openId)}
              busy={sendingLoading}
              invoice={invoices.byOrder[openId] || null}
              invoicesOn={invoices.enabled}
              handoff={orderReturns.incomingByOrder[openId] || null}
              returns={orderReturns.historyByOrder[openId]}
              review={selectedOrderReview}
              onAcknowledgeReview={() => orderReviews.acknowledgeOrder(openId)}
              acknowledging={orderReviews.acknowledgingOrderId === openId}
              reviewError={orderReviews.acknowledgeError}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {isInvoiceOpen && (
        <BoardPage key={`invoice-${wantedId}`} header={{ ...header, notifications: bell }}>
          {invoicePage.order ? (
            <OrderInvoice
              order={invoicePage.order}
              invoice={invoicePage.invoice}
              canWrite={invoicePage.canWrite}
              actorId={authUser?.id}
              share
              onBack={invoicePage.close}
              onSaved={() => Promise.all([invoices.refresh(), loadOpenOrder(wantedId), fetchOrders({ nextPage: page, silent: true }), orderReturns.refresh()])}
              onMessage={showToast}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {orderToEdit && (
        <EditOrderWindow
          order={orderToEdit}
          hasInvoice={Boolean(invoices.byOrder[orderToEdit.id]?.code)}
          actor={actor}
          onClose={() => setOrderToEdit(null)}
          onSave={handleSaveEditedOrder}
          clients={clients}
          clientsLoading={clientsLoading}
          recentClientIds={recentClientIds}
          onClientSearch={searchClients}
          onClientSaved={addClient}
        />
      )}
      {returningToCashier && selectedOrder && (
        <ReturnToCashierWindow
          order={selectedOrder}
          handoff={returningToCashier}
          busy={returningToCashierLoading}
          onClose={() => setReturningToCashier(null)}
          onConfirm={handleReturnToCashier}
        />
      )}
      <ProductionAssignmentModal
        open={!!sellerProductionOrder}
        order={sellerProductionOrder}
        loading={sellerProductionSaving}
        filesPending={!Array.isArray(sellerProductionOrder?.order_production_files)}
        unclassifiedHelp="A un archivo le falta su área de producción. Pide a Administración que la complete."
        onClose={() => setSellerProductionOrder(null)}
        onConfirm={handleConfirmSellerProductionAssignment}
      />
      <AssignModal
        open={!!sendingToQuotation}
        onClose={() => setSendingToQuotation(null)}
        order={sendingToQuotation}
        role="quote"
        defaultUserId={isOrderReturned(sendingToQuotation) ? (sendingToQuotation?.quote_id || "") : ""}
        onConfirm={handleConfirmSendToQuotation}
        loading={sendingLoading}
      />
      {cancelingOrder && (
        <CancelOrderWindow
          key={cancelingOrder.id}
          order={cancelingOrder}
          actor={actor}
          onClose={() => setCancelingOrder(null)}
          onCancel={handleConfirmCancel}
          cancelling={cancelLoading}
        />
      )}
      <ArchiveOrderWindow onClose={() => setArchivingOrder(null)} order={archivingOrder} onConfirm={handleConfirmArchiveOrder} loading={archiveLoading} />
      
      <BoardToast toast={toast} aside={Boolean(openId)} />
    </div>
  );
}
