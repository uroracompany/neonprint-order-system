import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { supabase } from "../../supabaseClient";
import { listMaterialCatalog, createMaterial } from "../services/materialsService";
import { useNavigate } from "react-router-dom";
import { useOrderDeepLink } from "../hooks/useOrderDeepLink";
import "../components/clients/AdminClientsModule.css";
import "../css-components/page-seller.css";
import "../css-components/page-production.css";
import "../css-components/page-quote.css";
import { Icons } from "../utils/icons";
import ArchiveOrderModal from "../components/ui/ArchiveOrderModal";
import CreateClientModal from "../components/ui/CreateClientModal";
import { AssignModal } from "../components/ui/AssignModal";
import {
  ORDER_STATUS,
  isPaymentPaid,
  isPaymentPartial,
  isPaymentProductionEligible,
} from "../utils/constants";
import { useAuth } from "../hooks/useAuth";
import { useSavedViewMode } from "../hooks/useSavedViewMode";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import { applyOrdersSnapshot } from "../utils/orderRealtime";
import NotificationCenter from "../components/NotificationCenter";
import SharedCreateOrderModal from "../components/orders/CreateOrderModal";
import SharedEditOrderModal from "../components/orders/EditOrderModal";
import SharedOrderDetailModal from "../components/orders/OrderDetailModal";
import SellerOrderDetail from "../components/orders/SellerOrderDetail";
import SemiAdminOperationalPanel from "../components/orders/SemiAdminOperationalPanel";
import ProductionAssignmentModal from "../components/orders/ProductionAssignmentModal";
import ReturnToDesignerModal from "../components/orders/ReturnToDesignerModal";
import StageTakeoverReasonModal from "../components/orders/StageTakeoverReasonModal";
import { needsStageTakeoverReason } from "../utils/semiAdminStageTakeover";
import { loadClients, searchClients } from "../utils/clients";
import { adminApiFetch } from "../utils/adminApi";
import ReturnToCashierModal from "../components/orders/ReturnToCashierModal";
import WorkbenchTopbar from "../components/workbench/WorkbenchTopbar";
import { buildProductionCatalogs } from "../utils/production";
import MaterialFormModal from "../components/materials/MaterialFormModal";
import { areOrderTimestampsEquivalent } from "../utils/orderTimestamp";
import { toUserMessage } from "../utils/userFacingError";
import SellerOrders from "../components/seller/SellerOrders";
import CancelOrderModal from "../components/orders/CancelOrderModal";
import { isOrderReturned } from "../utils/orderStage";
import { getPageOfOffset, getPageWindow } from "../utils/pageWindow";
import { copyText } from "../utils/copyText";
import { buildOrderTrackingUrl } from "../utils/orderTrackingUrl";
import { SELLER_FILTER_DEFAULTS, getSellerPageOptions } from "../utils/sellerOrderFilters";
import {
  SEMI_ADMIN_MIN_REASON_LENGTH,
  canCancelOrder,
  canSellerArchiveOrder,
  canSellerRouteExternalOrderToProduction,
} from "../utils/sellerOrderRules";

export { default as OrderDetailModal } from "../components/orders/OrderDetailModal";

const SELLER_HIDDEN_NOTIFICATION_EVENTS = new Set([
  "admin_edited_order",
  "designer_assigned",
  "quote_assigned",
]);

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
  const { user: authUser, profile: authProfile, signOut } = useAuth();
  const isSemiAdmin = authProfile?.role === "semi_admin";
  const actor = useMemo(() => ({ actorId: authUser?.id, isSemiAdmin }), [authUser?.id, isSemiAdmin]);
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
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useSavedViewMode("seller-orders", authUser?.id);
  // Cards side by side on this screen; null until the board measures it.
  const [cardColumns, setCardColumns] = useState(null);
  const listPlaceRef = useRef({ page: 1, offset: 0 });
  const [showCreate, setShowCreate] = useState(false);
  const [showNewClientModal, setShowNewClientModal] = useState(false);
  const [clientToSelectInOrderForm, setClientToSelectInOrderForm] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [semiAdminOperationLoading, setSemiAdminOperationLoading] = useState(false);
  const [semiAdminOperationalCatalogs, setSemiAdminOperationalCatalogs] = useState({});
  const [semiAdminProductionOrder, setSemiAdminProductionOrder] = useState(null);
  const [sellerProductionOrder, setSellerProductionOrder] = useState(null);
  const [sellerProductionSaving, setSellerProductionSaving] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [editingAssetsOnly, setEditingAssetsOnly] = useState(false);
  const [editingAsDesignResponsible, setEditingAsDesignResponsible] = useState(false);
  const [semiAdminStageTakeover, setSemiAdminStageTakeover] = useState(null);
  const [productionCatalog, setProductionCatalog] = useState({ materials: {}, terminations: {} });
  const [productionAreas, setProductionAreas] = useState([]);
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [materialFormName, setMaterialFormName] = useState("");
  const [materialFormAreaCode, setMaterialFormAreaCode] = useState("");
  const [materialFormError, setMaterialFormError] = useState("");
  const [materialFormSaving, setMaterialFormSaving] = useState(false);
  const [clients, setClients] = useState([]);
  const [clientsLoading, setClientsLoading] = useState(true);
  const catalogsStartedRef = useRef(false);
  const [user, setUser] = useState(null);
  const [cancelingOrder, setCancelingOrder] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [archivingOrder, setArchivingOrder] = useState(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [sendingToDesigner, setSendingToDesigner] = useState(null);
  const [sendingToQuotation, setSendingToQuotation] = useState(null);
  const [semiAdminQuoteAssignment, setSemiAdminQuoteAssignment] = useState(null);
  const [semiAdminQuoteResponsibilityReassignment, setSemiAdminQuoteResponsibilityReassignment] = useState(null);
  const [semiAdminQuoteReturn, setSemiAdminQuoteReturn] = useState(null);
  const [semiAdminDesignReassignment, setSemiAdminDesignReassignment] = useState(null);
  const [sendingLoading, setSendingLoading] = useState(false);
  const [returningToCashier, setReturningToCashier] = useState(null);
  const [returningToCashierLoading, setReturningToCashierLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const toastTimeoutRef = useRef(null);
  const ordersRequestIdRef = useRef(0);
  const visibleOrdersLoadIdRef = useRef(0);
  const visibleOrdersLoadingRef = useRef(false);
  const pendingSellerRealtimeChangesRef = useRef(new Map());
  const sellerRealtimeDrainRef = useRef(null);
  const notif = useNotifications(user?.id);
  const orderReviews = useOrderEventReviews(user?.id);
  const orderReturns = useOrderReturnHandoffs(user?.id);
  const pendingOrderReviews = orderReviews.pendingByOrder;
  const selectedOrderReview = selectedOrder ? pendingOrderReviews[selectedOrder.id] || null : null;
  const showToast = useCallback((message, type = "success") => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastMsg({ message, type });
    toastTimeoutRef.current = setTimeout(() => setToastMsg(null), type === "error" ? 5000 : 2500);
  }, []);

  useEffect(() => () => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
  }, []);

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

  const { pageSize, reserveFirstSlot } = getSellerPageOptions({ viewMode, columns: cardColumns, search: debouncedSearch, filters });
  const fetchOrders = useCallback(async ({
    nextPage = page,
    silent = false,
  } = {}) => {
    if (!authUser?.id) {
      setOrders([]);
      setSemiAdminOperationalCatalogs({});
      setOrdersTotal(0);
      setTotalPages(1);
      setSellerSummary(EMPTY_SELLER_SUMMARY);
      setOrdersError(null);
      setOrdersLoaded(false);
      visibleOrdersLoadingRef.current = false;
      setLoading(false);
      return;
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

      if (requestId !== ordersRequestIdRef.current) return;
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
      setSemiAdminOperationalCatalogs(isSemiAdmin && result?.operational_catalogs && typeof result.operational_catalogs === "object"
        ? result.operational_catalogs
        : {});
      setOrdersTotal(Number(result?.total) || 0);
      setTotalPages(resolvedTotalPages);
      if (Object.prototype.hasOwnProperty.call(result || {}, "summary")) {
        setSellerSummary({ ...EMPTY_SELLER_SUMMARY, ...(result.summary || {}) });
      }
      if (Number(result?.page) && Number(result.page) !== page) setPage(Number(result.page));
    } catch (error) {
      if (requestId !== ordersRequestIdRef.current) return;
      if (silent) {
        console.warn("No se pudo refrescar ordenes en segundo plano:", error?.message || error);
      } else {
        setOrdersError(toUserMessage(error, "No se pudieron cargar las ordenes", { context: "pages-seller" }).message);
      }
    } finally {
      if (isVisibleLoad && visibleLoadId === visibleOrdersLoadIdRef.current) {
        visibleOrdersLoadingRef.current = false;
        setLoading(false);
        if (pendingSellerRealtimeChangesRef.current.size && sellerRealtimeDrainRef.current) {
          const queuedChanges = [...pendingSellerRealtimeChangesRef.current.values()];
          pendingSellerRealtimeChangesRef.current.clear();
          queueMicrotask(() => sellerRealtimeDrainRef.current?.({
            tables: new Set(queuedChanges.map((change) => change.table)),
            changes: queuedChanges,
          }));
        }
      }
    }
  }, [
    authUser?.id,
    isSemiAdmin,
    debouncedSearch,
    filters,
    page,
    pageSize,
    reserveFirstSlot,
    runSellerOrderAction,
  ]);

  const openOrderDetail = useCallback((order) => {
    setSelectedOrder(order);
  }, []);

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
  }, [search]);

  const changeFilters = useCallback((patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }, []);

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
  }, []);

  // The other view, or another number of cards side by side, opens on the same part of the list. The place is
  // remembered, so that resizing the window back and forth returns to the same page.
  const changeLayout = (next) => {
    const pageOptions = (layout) => getSellerPageOptions({ ...layout, search: debouncedSearch, filters });
    const place = listPlaceRef.current;
    const offset = place.page === page ? place.offset : getPageWindow({ ...pageOptions({ viewMode, columns: cardColumns }), page }).offset;
    const nextPage = getPageOfOffset({ ...pageOptions({ viewMode, columns: cardColumns, ...next }), offset });
    listPlaceRef.current = { page: nextPage, offset };
    setPage(nextPage);
  };

  const changeViewMode = (nextView) => {
    changeLayout({ viewMode: nextView });
    setViewMode(nextView);
  };

  const changeCardColumns = (columns) => {
    if (columns === cardColumns) return;
    changeLayout({ columns });
    setCardColumns(columns);
  };

  const isPageSizeKnown = viewMode !== "cards" || cardColumns !== null;
  useEffect(() => {
    if (isPageSizeKnown) fetchOrders({ nextPage: page });
  }, [fetchOrders, isPageSizeKnown, page]);

  // SincronizaciÃ³n en tiempo real + refresco al volver a la pÃ¡gina
  const sellerUserId = user?.id;
  const refreshSellerOrdersSilently = useCallback(async (changeSet) => {
    if (!sellerUserId) return;
    const changes = Array.isArray(changeSet?.changes) ? [...changeSet.changes] : [];
    const changedTables = changeSet?.tables;
    if (changes.length === 0 && changedTables) {
      const tableNames = changedTables instanceof Set ? [...changedTables] : Array.isArray(changedTables) ? changedTables : [];
      tableNames.forEach((table) => changes.push({ table, id: null, operation: "RECONCILE" }));
    }
    if (visibleOrdersLoadingRef.current) {
      changes.forEach((change) => {
        if (!change?.table) return;
        const key = `${change.table}:${change.id || "*"}:${change.operation || "UPDATE"}`;
        pendingSellerRealtimeChangesRef.current.set(key, {
          table: change.table,
          id: change.id || null,
          operation: change.operation || "UPDATE",
        });
      });
      return;
    }
    await fetchOrders({ nextPage: page, silent: true });
    const productionFilesChanged = changedTables instanceof Set
      ? changedTables.has("order_production_files")
      : Array.isArray(changedTables) && changedTables.includes("order_production_files");
    const openOrderId = selectedOrder?.id;
    if (!productionFilesChanged || !openOrderId) return;

    try {
      const result = await runSellerOrderAction("detail", { order_id: openOrderId });
      if (!result?.order) return;
      setSelectedOrder((current) => current?.id === openOrderId ? result.order : current);
      setEditingOrder((current) => current?.id === openOrderId ? { ...current, ...result.order } : current);
    } catch (error) {
      console.warn("No se pudo refrescar el detalle tras un cambio de archivos:", error?.message || error);
    }
  }, [fetchOrders, page, runSellerOrderAction, selectedOrder?.id, sellerUserId]);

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
    tables: ["orders", "order_production_files"],
  });

  const loadSellerCatalogs = useCallback(() => {
    if (!authUser?.id || catalogsStartedRef.current) return;
    catalogsStartedRef.current = true;
    setClientsLoading(true);
    Promise.all([
      listMaterialCatalog(),
      supabase.from("production_terminations").select("name,production_area_code").order("name"),
      supabase.from("production_areas").select("code,label").eq("is_active", true).order("label"),
      loadClients(supabase),
    ]).then(([materialsResult, terminationsResult, areasResult, loadedClients]) => {
      setProductionCatalog(buildProductionCatalogs(materialsResult.data || [], terminationsResult.data || []));
      setProductionAreas(areasResult.data || []);
      setClients(loadedClients);
    }).catch((error) => {
      console.warn("No se pudieron cargar los catálogos de Ventas:", error?.message || error);
    }).finally(() => setClientsLoading(false));
  }, [authUser?.id]);

  const openMaterialModal = useCallback(() => {
    if (!isSemiAdmin) return;
    loadSellerCatalogs();
    setMaterialFormName("");
    setMaterialFormAreaCode("");
    setMaterialFormError("");
    setShowMaterialModal(true);
  }, [isSemiAdmin, loadSellerCatalogs]);

  const saveSemiAdminMaterial = useCallback(async () => {
    const name = materialFormName.trim();
    if (name.length < 2) {
      setMaterialFormError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    if (!materialFormAreaCode) {
      setMaterialFormError("Selecciona el área de producción.");
      return;
    }
    setMaterialFormSaving(true);
    setMaterialFormError("");
    try {
      const { error } = await createMaterial({ name, production_area_code: materialFormAreaCode });
      if (error) {
        if (error.code === "23505") throw new Error("Ya existe un material con ese nombre en esta área.");
        throw error;
      }
      const { data: materialsData } = await listMaterialCatalog();
      const { data: terminationsData } = await supabase
        .from("production_terminations")
        .select("name,production_area_code")
        .order("name");
      setProductionCatalog(buildProductionCatalogs(materialsData || [], terminationsData || []));
      setShowMaterialModal(false);
    } catch (error) {
      setMaterialFormError(error?.message || "No se pudo crear el material.");
    } finally {
      setMaterialFormSaving(false);
    }
  }, [materialFormAreaCode, materialFormName]);

  // Catalogs are not needed to render the order queue. Defer them until after
  // the first paint, while opening a form still loads them immediately.
  useEffect(() => {
    const timer = window.setTimeout(loadSellerCatalogs, 800);
    return () => window.clearTimeout(timer);
  }, [loadSellerCatalogs]);

  useEffect(() => {
    if (showCreate || editingOrder) loadSellerCatalogs();
  }, [editingOrder, loadSellerCatalogs, showCreate]);

  const handleClientSearch = useCallback(async (query) => {
    const results = await searchClients(supabase, query);
    setClients((prev) => {
      const byId = new Map(prev.map((client) => [client.id, client]));
      results.forEach((client) => byId.set(client.id, client));
      return [...byId.values()].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    });
    return results;
  }, []);

  const handleLogout = async () => { await signOut(); navigate("/"); };

  const handleNewClientCreated = async (newClient, options = {}) => {
    setClients(prev => {
      const exists = prev.some(c => c.id === newClient.id);
      return exists ? prev : [...prev, newClient].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    });
    if (showCreate) {
      setClientToSelectInOrderForm(newClient);
    }
    notif.showActionNotification({
      type: "info",
      title: options.reusedExisting ? "Cliente vinculado" : "Cliente registrado",
      message: options.reusedExisting
        ? `Cliente "${newClient.name}" encontrado y vinculado correctamente.`
        : `Cliente "${newClient.name}" registrado correctamente.`,
      metadata: {
        variant: "success",
        event_kind: options.reusedExisting ? "client_reused" : "client_created",
        client_id: newClient.id,
      },
    });
  };

  // â”€â”€ Funcion para cancelar orden â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleCancelOrder = (order) => {
    if (!canCancelOrder(order, actor)) {
      showToast(isSemiAdmin
        ? "Solo puedes cancelar órdenes activas previas a Producción con pago pendiente."
        : "La orden no está disponible para cancelar.", "error");
      return;
    }
    if (isPaymentPartial(order?.payment_status)) {
      showToast("No se puede cancelar una orden con pago parcial", "error");
      return;
    }

    // ValidaciÃ³n: No permitir cancelar Ã³rdenes pagadas
    if (isPaymentPaid(order?.payment_status)) {
      showToast("No se puede cancelar una orden que ya ha sido pagada", "error");
      return;
    }
    setCancelingOrder(order);
  };

  const handleConfirmCancel = async (reason) => {
    if (!cancelingOrder) return;
    if (!canCancelOrder(cancelingOrder, actor)) {
      showToast("La orden ya no está disponible para cancelar.", "error");
      setCancelingOrder(null);
      return;
    }
    
    // ValidaciÃ³n adicional: Verificar nuevamente que no estÃ© pagada
    if (isPaymentPartial(cancelingOrder?.payment_status)) {
      showToast("No se puede cancelar una orden con pago parcial", "error");
      setCancelingOrder(null);
      return;
    }

    if (isPaymentPaid(cancelingOrder?.payment_status)) {
      showToast("No se puede cancelar una orden que ya ha sido pagada", "error");
      setCancelingOrder(null);
      return;
    }
    
    if (!String(reason || "").trim()) {
      showToast("Debes indicar el motivo de cancelacion", "error");
      return;
    }
    if (isSemiAdmin && String(reason).trim().length < SEMI_ADMIN_MIN_REASON_LENGTH) {
      showToast("Indica un motivo de al menos 10 caracteres.", "error");
      return;
    }
    
    setCancelLoading(true);
    try {
      const result = await runSellerOrderAction("cancel", {
        order_id: cancelingOrder.id,
        reason: String(reason).trim(),
        expected_updated_at: cancelingOrder.updated_at,
      });

      setCancelingOrder(null);
      if (result?.order) setSelectedOrder((current) => current?.id === result.order.id ? result.order : current);
      await fetchOrders({ nextPage: page, silent: true });
      await notif.refresh({ showNewToasts: true });
    } catch (error) {
      showToast(toUserMessage(error, "Error al cancelar la orden", { context: "pages-seller" }).message, "error");
    } finally {
      setCancelLoading(false);
    }
  };

  // â”€â”€ Ver detalles de orden â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleViewOrder = useCallback(async (order) => {
    if (!order?.id) return;

    try {
      const result = await runSellerOrderAction("detail", { order_id: order.id });
      openOrderDetail(result?.order || order);
    } catch (error) {
      showToast(toUserMessage(error, "No se pudo cargar el detalle de la orden", { context: "pages-seller" }).message, "error");
      openOrderDetail(order);
    }
  }, [openOrderDetail, runSellerOrderAction, showToast]);

  const handleOpenSellerProductionAssignment = useCallback(async (orderOverride = null) => {
    const sourceOrder = orderOverride || selectedOrder;
    if (isSemiAdmin || !sourceOrder?.id || sellerProductionSaving) return;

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
      showToast(toUserMessage(error, "No se pudo preparar el envío a Producción.", { context: "pages-seller" }).message, "error");
    }
  }, [isSemiAdmin, runSellerOrderAction, selectedOrder, sellerProductionSaving, showToast]);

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
        setSelectedOrder((current) => current?.id === result.order.id ? { ...current, ...result.order } : current);
        setSellerProductionOrder(null);
        await fetchOrders({ nextPage: page, silent: true });
      }
    } catch (error) {
      showToast(toUserMessage(error, "No se pudo enviar la orden a Producción.", { context: "pages-seller" }).message, "error");
    } finally {
      setSellerProductionSaving(false);
    }
  }, [fetchOrders, page, runSellerOrderAction, sellerProductionOrder, sellerProductionSaving, showToast]);

  const handleEditOrder = useCallback(async (order) => {
    if (!order?.id) return;

    try {
      const result = await runSellerOrderAction("detail", { order_id: order.id });
      if (!result?.order) {
        throw new Error("No se recibieron los datos completos de la orden.");
      }
      setEditingAssetsOnly(false);
      setEditingOrder(result.order);
    } catch (error) {
      showToast(toUserMessage(error, "No se pudo cargar la orden para editarla", { context: "pages-seller" }).message, "error");
    }
  }, [runSellerOrderAction, showToast]);

  const handleSemiAdminOperation = useCallback(async (action, payload, orderOverride = null) => {
    const operationOrder = orderOverride || selectedOrder;
    if (!isSemiAdmin || !operationOrder?.id || semiAdminOperationLoading) return;

    const operationOrderId = operationOrder.id;
    const mergeConfirmedOrder = (current, confirmedOrder) => {
      if (current?.id !== operationOrderId || !confirmedOrder) return current;
      // Command responses can omit relations included by the detail endpoint.
      // Keep them until the non-blocking reconciliation completes.
      return { ...current, ...confirmedOrder };
    };

    setSemiAdminOperationLoading(true);
    try {
      const result = await runSellerOrderAction(action, {
        ...payload,
        order_id: operationOrderId,
        expected_updated_at: operationOrder.updated_at,
      });

      // Apply the command-confirmed state before any follow-up request. The
      // advanced configuration and detail modal consume selectedOrder directly,
      // so a reassignment appears in the open modal without a close/reopen.
      setSelectedOrder((current) => mergeConfirmedOrder(current, result?.order));
      // Reconciliation must not delay the confirmed UI update or require a
      // page refresh. It supplies complete relations, list data and notices.
      void (async () => {
        try {
          const detail = await runSellerOrderAction("detail", { order_id: operationOrderId });
          if (detail?.order) {
            setSelectedOrder((current) => mergeConfirmedOrder(current, detail.order));
            setEditingOrder((current) => mergeConfirmedOrder(current, detail.order));
          }
        } catch (refreshError) {
          console.warn("No se pudo reconciliar el detalle tras la operación operativa:", refreshError?.message || refreshError);
        }

        try {
          await Promise.all([
            fetchOrders({ nextPage: page, silent: true }),
            notif.refresh({ showNewToasts: true }),
          ]);
        } catch (refreshError) {
          console.warn("No se pudo reconciliar la lista tras la operación operativa:", refreshError?.message || refreshError);
        }
      })();

      return result;
    } catch (error) {
      showToast(toUserMessage(error, "No se pudo completar la acción operativa.", { context: "pages-seller" }).message, "error");
      return null;
    } finally {
      setSemiAdminOperationLoading(false);
    }
  }, [fetchOrders, isSemiAdmin, notif, page, runSellerOrderAction, selectedOrder, semiAdminOperationLoading, showToast]);

  const handleConfirmSemiAdminQuoteAssignment = useCallback(async (quoteId) => {
    if (!semiAdminQuoteAssignment) return;
    const result = await handleSemiAdminOperation("send_design_to_quote", { quote_id: quoteId }, semiAdminQuoteAssignment);
    if (result) setSemiAdminQuoteAssignment(null);
  }, [handleSemiAdminOperation, semiAdminQuoteAssignment]);

  // Owner decision D5: taking a stage from its current responsible asks for a reason first.
  const requestSemiAdminStageResponsibility = useCallback(async (order, stage, assigneeId) => {
    const targetOrder = order || selectedOrder;
    if (!targetOrder?.id || !stage || !assigneeId) return null;
    if (needsStageTakeoverReason(targetOrder, stage, assigneeId, authUser?.id)) {
      setSemiAdminStageTakeover({ order: targetOrder, stage, assigneeId });
      return { pending: true };
    }
    return handleSemiAdminOperation("stage_responsibility", { stage, assignee_id: assigneeId }, targetOrder);
  }, [authUser?.id, handleSemiAdminOperation, selectedOrder]);

  const handleConfirmSemiAdminStageTakeover = useCallback(async (reason) => {
    const takeover = semiAdminStageTakeover;
    if (!takeover?.order?.id || String(reason || "").trim().length < SEMI_ADMIN_MIN_REASON_LENGTH) return;
    const result = await handleSemiAdminOperation(
      "stage_responsibility",
      { stage: takeover.stage, assignee_id: takeover.assigneeId, reason: String(reason).trim() },
      takeover.order
    );
    if (result) setSemiAdminStageTakeover(null);
  }, [handleSemiAdminOperation, semiAdminStageTakeover]);

  const handleSemiAdminPanelAction = useCallback((action, payload = {}) => (
    action === "stage_responsibility"
      ? requestSemiAdminStageResponsibility(selectedOrder, payload.stage, payload.assignee_id)
      : handleSemiAdminOperation(action, payload)
  ), [handleSemiAdminOperation, requestSemiAdminStageResponsibility, selectedOrder]);

  const handleConfirmSemiAdminQuoteResponsibilityReassignment = useCallback(async (quoteId) => {
    if (!semiAdminQuoteResponsibilityReassignment) return;
    const result = await requestSemiAdminStageResponsibility(semiAdminQuoteResponsibilityReassignment, "quote", quoteId);
    if (result) setSemiAdminQuoteResponsibilityReassignment(null);
  }, [requestSemiAdminStageResponsibility, semiAdminQuoteResponsibilityReassignment]);

  const handleConfirmSemiAdminDesignReassignment = useCallback(async (designerId) => {
    if (!semiAdminDesignReassignment) return;
    const result = await requestSemiAdminStageResponsibility(semiAdminDesignReassignment, "design", designerId);
    if (result) setSemiAdminDesignReassignment(null);
  }, [requestSemiAdminStageResponsibility, semiAdminDesignReassignment]);

  const handleOpenSemiAdminProductionAssignment = useCallback(async () => {
    if (!selectedOrder?.id || semiAdminOperationLoading) return;
    try {
      const detail = await runSellerOrderAction("detail", { order_id: selectedOrder.id });
      setSemiAdminProductionOrder(detail?.order || selectedOrder);
    } catch (error) {
      showToast(toUserMessage(error, "No se pudo preparar la asignación de Producción.", { context: "pages-seller" }).message, "error");
    }
  }, [runSellerOrderAction, selectedOrder, semiAdminOperationLoading, showToast]);

  const handleConfirmSemiAdminProductionAssignment = useCallback(async (assignments) => {
    const targetOrder = semiAdminProductionOrder;
    const result = await handleSemiAdminOperation("route_production", { area_assignments: assignments }, targetOrder);
    if (result?.order) setSemiAdminProductionOrder(null);
  }, [handleSemiAdminOperation, semiAdminProductionOrder]);

  const handleConfirmSemiAdminQuoteReturn = useCallback(async (reason) => {
    const returnContext = semiAdminQuoteReturn;
    const returnOrder = returnContext?.order || null;
    const actionKey = returnContext?.actionKey || "return_quote_to_design";
    if (!returnOrder?.id || reason.trim().length < 10) return;
    const result = await handleSemiAdminOperation(actionKey, { reason }, returnOrder);
    if (result) {
      setSemiAdminQuoteReturn(null);
    }
  }, [handleSemiAdminOperation, semiAdminQuoteReturn]);

  const loadSemiAdminOperationalCatalog = useCallback(async (orderId) => {
    if (!isSemiAdmin || !orderId) return { actions: [], unavailable_actions: [] };
    const result = await runSellerOrderAction("operational_catalog", { order_id: orderId });
    return result?.catalog || { actions: [], unavailable_actions: [] };
  }, [isSemiAdmin, runSellerOrderAction]);

  const getSemiAdminRowActions = useCallback((order) => {
    if (!isSemiAdmin || !order?.id) return [];
    const catalog = semiAdminOperationalCatalogs[order.id];
    if (!catalog || !areOrderTimestampsEquivalent(catalog.order_updated_at, order.updated_at)) return [];
    return Array.isArray(catalog.actions) ? catalog.actions : [];
  }, [isSemiAdmin, semiAdminOperationalCatalogs]);

  // Push / notification landing: ?orderId= opens that order once the list is loaded.
  useOrderDeepLink({ orders, ready: ordersLoaded && !loading && !ordersError, openOrder: handleViewOrder });

  const handleOpenSemiAdminRowAction = async (action, order) => {
    if (!isSemiAdmin || !action?.key || !order?.id || semiAdminOperationLoading) return;
    const allowedAction = getSemiAdminRowActions(order).find((item) => item.key === action.key);
    if (!allowedAction) return;

    if (action.key === "send_to_designer") {
      setSendingToDesigner(order);
      return;
    }
    if (action.key === "send_to_quote") {
      setSendingToQuotation(order);
      return;
    }
    if (action.key === "send_design_to_quote") {
      setSemiAdminQuoteAssignment(order);
      return;
    }
    if (action.key === "return_design_to_sales"
      && order.status === ORDER_STATUS.IN_DESIGN
      && order.order_design_type === "INTERNAL_DESING") {
      setSemiAdminQuoteReturn({ order, actionKey: action.key, targetOverride: "sales" });
      return;
    }
    if (action.key === "return_quote_to_previous_stage"
      && order.status === ORDER_STATUS.IN_QUOTE
      && order.payment_status === "Pending_Payment"
      && ["sales", "design"].includes(action.target_stage)) {
      setSemiAdminQuoteReturn({
        order,
        actionKey: action.key,
        targetOverride: action.target_stage === "sales" ? "sales" : "designer",
      });
      return;
    }
    if (action.key === "route_production") {
      if (order.status !== ORDER_STATUS.IN_QUOTE
        || !isPaymentProductionEligible(order.payment_status)
        || !order.production_authorized_at
        || !order.production_authorized_by) return;
      try {
        const detail = await runSellerOrderAction("detail", { order_id: order.id });
        if (detail?.order) setSemiAdminProductionOrder(detail.order);
      } catch (error) {
        showToast(toUserMessage(error, "No se pudo preparar la asignación de Producción.", { context: "pages-seller" }).message, "error");
      }
    }
  };

  const canSellerRouteToProduction = canSellerRouteExternalOrderToProduction(selectedOrder, actor);

  const handleCopyTrackingLink = async (order) => {
    const copied = await copyText(buildOrderTrackingUrl(order.tracking_token));
    showToast(copied ? "Enlace de seguimiento copiado" : "No se pudo copiar el enlace. Ábrelo desde el detalle.", copied ? "success" : "error");
  };

  // Runs the button pressed on a card or row (utils/sellerOrderView.js names the actions).
  const handleOrderAction = (action, order) => {
    if (action.operational) {
      void handleOpenSemiAdminRowAction(action.operational, order);
      return;
    }
    const run = {
      view: handleViewOrder,
      copy_link: handleCopyTrackingLink,
      edit: handleEditOrder,
      archive: handleArchiveOrder,
      cancel: handleCancelOrder,
      send_to_designer: setSendingToDesigner,
      send_to_quote: handleSendToQuotation,
      route_production: handleOpenSellerProductionAssignment,
    }[action.key];
    run?.(order);
  };

  const sellerProductionAction = canSellerRouteToProduction ? (
    <button
      type="button"
      className={isSemiAdmin ? "pa-order-action pa-order-action-production" : "designer-order-modal__button designer-order-modal__button--production"}
      // The detail modal invokes this handler from a button event.  Keep the
      // order explicit so the event object is never mistaken for an order
      // override (the row actions already pass their order explicitly).
      onClick={() => handleOpenSellerProductionAssignment(selectedOrder)}
      disabled={sellerProductionSaving}
    >
      {isSemiAdmin ? <span className="pa-order-action-icon" aria-hidden="true"><Icons.Package /></span> : <Icons.Package aria-hidden="true" />}
      {sellerProductionSaving ? "Preparando..." : "Enviar a Producción"}
    </button>
  ) : null;

  // â”€â”€ Enviar a DiseÃ±o â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSendToDesigner = (order) => {
    setSendingToDesigner(order);
  };

  // â”€â”€ Enviar a CotizaciÃ³n (DiseÃ±o Externo) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSendToQuotation = (order) => {
    setSelectedOrder(null);
    setSendingToQuotation(order);
  };

  const handleConfirmSendToQuotation = async (quoteUserId) => {
    if (!sendingToQuotation) return;

    setSendingLoading(true);

    try {
      await runSellerOrderAction("send_to_quote", {
        order_id: sendingToQuotation.id,
        quote_user_id: quoteUserId,
        expected_updated_at: sendingToQuotation.updated_at,
      });

      setSendingToQuotation(null);
      setSelectedOrder((current) => current?.id === sendingToQuotation.id ? null : current);
      await fetchOrders({ nextPage: page, silent: true });
      await notif.refresh({ showNewToasts: true });
    } catch (error) {
      showToast(toUserMessage(error, "Error al enviar a caja", { context: "pages-seller" }).message, "error");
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
    setSelectedOrder(null);
    await Promise.all([
      fetchOrders({ nextPage: page, silent: true }),
      orderReturns.refresh(),
      notif.refresh({ showNewToasts: true }),
    ]);
  };

  const handleConfirmSendToDesigner = async (designerId) => {
    if (!sendingToDesigner) return;

    setSendingLoading(true);

    try {
      const result = await runSellerOrderAction("send_to_designer", {
        order_id: sendingToDesigner.id,
        designer_id: designerId,
        expected_updated_at: sendingToDesigner.updated_at,
      });

      setSendingToDesigner(null);
      await fetchOrders({ nextPage: page, silent: true });
      await notif.refresh({ showNewToasts: true });

      if (result?.order) {
        setSelectedOrder((current) => current?.id === result.order.id ? result.order : current);
      }
    } catch (err) {
      console.error("Error inesperado:", err);
      showToast(toUserMessage(err, "No se pudo completar la operación por un error inesperado.", { context: "pages-seller" }).message, "error");
    } finally {
      setSendingLoading(false);
    }
  };

  const handleOrderUpdated = useCallback(async (updatedOrder) => {
    const orderId = updatedOrder?.id || editingOrder?.id;
    if (!orderId) return;

    const applyConfirmedOrder = (current) => {
      if (current?.id !== orderId || !updatedOrder) return current;
      // The mutation response can omit relations loaded by the detail endpoint.
      // Preserve those until the authoritative detail refresh below completes.
      return { ...current, ...updatedOrder };
    };

    // Detail and asset editor use this same order snapshot. Apply the confirmed
    // mutation before the follow-up request so their file data never waits for a
    // close/reopen cycle.
    setSelectedOrder(applyConfirmedOrder);
    setEditingOrder(applyConfirmedOrder);

    try {
      const result = await runSellerOrderAction("detail", { order_id: orderId });
      const refreshedOrder = result?.order || updatedOrder;
      if (refreshedOrder) {
        setSelectedOrder((current) => current?.id === orderId ? refreshedOrder : current);
        setEditingOrder((current) => current?.id === orderId ? refreshedOrder : current);
      }
    } catch (error) {
      if (updatedOrder) {
        setSelectedOrder((current) => current?.id === orderId ? updatedOrder : current);
        setEditingOrder((current) => current?.id === orderId ? { ...current, ...updatedOrder } : current);
      }
      console.warn("No se pudo recargar el detalle actualizado de la orden:", error?.message || error);
    }

    await fetchOrders({ nextPage: page, silent: true });
  }, [editingOrder?.id, fetchOrders, page, runSellerOrderAction]);

  const handleSemiAdminAssetSaved = useCallback(() => {
    showToast("Archivo agregado correctamente.", "success");
  }, [showToast]);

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
      if (result?.order) setSelectedOrder((current) => current?.id === result.order.id ? result.order : current);
      await fetchOrders({ nextPage: page, silent: true });
      setArchivingOrder(null);
    } catch (error) {
      showToast(toUserMessage(error, "Error al archivar la orden", { context: "pages-seller" }).message, "error");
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
    () => notif.toasts.filter(isSellerVisibleNotification),
    [notif.toasts]
  );

  const visibleSellerUnreadCount = useMemo(
    () => visibleSellerNotifications.filter((notification) => !notification.is_read && !notification.is_archived).length,
    [visibleSellerNotifications]
  );

  const sellerDisplayName = user?.displayName || user?.email?.split("@")[0] || (isSemiAdmin ? "Semi-Administrador" : "Vendedor");
  const sellerModuleTitle = isSemiAdmin ? "Semi-Administrador" : "Ventas";
  const sellerTodayLabel = new Date().toLocaleDateString("es-DO", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  return (
    // Stage 1B of plan 20261216-seller-semiadmin-admin-modules: Sales uses the Designer's workbench (top bar, compact
    // metrics, filter card, cards) instead of the sidebar layout. Data, permissions and actions are unchanged.
    <div className="pd-root ps-seller-workbench">
      <div className="pd-main-wrap">
        <WorkbenchTopbar
          title={`${sellerModuleTitle} — ${sellerDisplayName}`}
          dateLabel={sellerTodayLabel}
          onNewOrder={() => setShowCreate(true)}
          onRefresh={() => fetchOrders({ nextPage: page })}
          onLogout={handleLogout}
          notifications={(
            <NotificationCenter
              notifications={visibleSellerNotifications}
              unreadCount={visibleSellerUnreadCount}
              toasts={visibleSellerToasts}
              onMarkAsRead={notif.markAsRead}
              onMarkAllAsRead={notif.markAllAsRead}
              onArchive={notif.archive}
              onDelete={notif.deleteNotification}
              onDismissToast={notif.dismissToast}
              pushState={notif.pushState}
              pushEnabled={notif.pushEnabled}
              pushLoading={notif.pushLoading}
              pushError={notif.pushError}
              onEnablePush={notif.enablePush}
              onDisablePush={notif.disablePush}
              orders={orders}
              onOpenOrder={(order) => handleViewOrder(order)}
            />
          )}
        >
          <button className="pd-topbar-catalog-btn" type="button" onClick={() => setShowNewClientModal(true)} aria-label="Agregar cliente">
            <Icons.User />
            <span>Agregar cliente</span>
          </button>
          {isSemiAdmin && (
            <button className="pd-topbar-catalog-btn" type="button" onClick={openMaterialModal} aria-label="Agregar material">
              <Icons.Package />
              <span>Agregar material</span>
            </button>
          )}
        </WorkbenchTopbar>

        <main className="ps-orders-main">
          <SellerOrders
            orders={orders}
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
            onCreate={() => setShowCreate(true)}
            onAction={handleOrderAction}
            clients={clients}
            reviews={pendingOrderReviews}
            actor={actor}
            getOperationalActions={getSemiAdminRowActions}
            busy={semiAdminOperationLoading}
          />
        </main>
      </div>

      <MaterialFormModal
        open={showMaterialModal}
        onClose={() => setShowMaterialModal(false)}
        areas={productionAreas}
        name={materialFormName}
        areaCode={materialFormAreaCode}
        error={materialFormError}
        saving={materialFormSaving}
        onNameChange={(value) => { setMaterialFormName(value); setMaterialFormError(""); }}
        onAreaChange={(value) => { setMaterialFormAreaCode(value); setMaterialFormError(""); }}
        onSave={saveSemiAdminMaterial}
      />

      <SharedCreateOrderModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={async () => {
          await fetchOrders({ nextPage: 1 });
          await notif.refresh({ showNewToasts: true });
        }}
        userId={user?.id}
        productionCatalog={productionCatalog}
        clients={clients}
        clientsLoading={clientsLoading}
        onClientSearch={handleClientSearch}
        onAddNewClient={() => setShowNewClientModal(true)}
        clientToSelect={clientToSelectInOrderForm}
        onClientToSelectConsumed={() => setClientToSelectInOrderForm(null)}
        isSemiAdmin={isSemiAdmin}
        appearance="designer"
        internalDesignOnly
        cashierInvoiceOnly
        salesMinimalCreate
      />
      <SharedEditOrderModal
        open={!!editingOrder}
        onClose={() => {
          setEditingOrder(null);
          setEditingAssetsOnly(false);
          setEditingAsDesignResponsible(false);
        }}
        order={editingOrder}
        onUpdated={handleOrderUpdated}
        onAssetSaved={isSemiAdmin && editingAssetsOnly ? handleSemiAdminAssetSaved : undefined}
        productionCatalog={productionCatalog}
        clients={clients}
        clientsLoading={clientsLoading}
        onClientSearch={handleClientSearch}
        editMode="seller"
        appearance="designer"
        salesMinimalEdit={!(isSemiAdmin && editingAsDesignResponsible)}
        isSemiAdmin={isSemiAdmin}
        actorId={authUser?.id || ""}
        assetsOnly={editingAssetsOnly}
        semiAdminVariant={isSemiAdmin && editingAssetsOnly}
        keepOpenAfterAssetSave={isSemiAdmin && editingAssetsOnly}
        requireWorkOrder={isSemiAdmin && editingAssetsOnly}
        lockClientIdentity={isSemiAdmin && editingOrder?.seller_id !== authUser?.id && editingOrder?.created_by !== authUser?.id}
      />
      <SharedOrderDetailModal
        detailSections={SellerOrderDetail}
        appearance="designer"
        open={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        closeOnBackdrop={!semiAdminOperationLoading}
        closeOnEscape={!semiAdminOperationLoading}
        order={selectedOrder}
        user={user}
        pendingReview={selectedOrderReview}
        onAcknowledgeReview={selectedOrderReview ? () => orderReviews.acknowledgeOrder(selectedOrder.id) : undefined}
        reviewAcknowledging={orderReviews.acknowledgingOrderId === selectedOrder?.id}
        reviewError={orderReviews.acknowledgeError}
        onSendToDesigner={handleSendToDesigner}
        onSendToQuotation={handleSendToQuotation}
        returnHandoff={selectedOrder ? orderReturns.incomingByOrder[selectedOrder.id] : null}
        returnHistory={selectedOrder ? orderReturns.historyByOrder[selectedOrder.id] || [] : []}
        onReturnToCashier={setReturningToCashier}
        productionAction={sellerProductionAction}
        adminActions={isSemiAdmin ? (
          <SemiAdminOperationalPanel
            order={selectedOrder}
            productionCatalog={productionCatalog}
            onAction={handleSemiAdminPanelAction}
            onLoadCatalog={loadSemiAdminOperationalCatalog}
            onOpenDesignEditor={() => {
              setEditingAssetsOnly(true);
              setEditingOrder(selectedOrder);
            }}
            onOpenOrderEditor={() => {
              // Design hat: the full designer edit, including the work description Caja requires.
              setEditingAssetsOnly(false);
              setEditingAsDesignResponsible(true);
              setEditingOrder(selectedOrder);
            }}
            onOpenDesignReassignment={() => setSemiAdminDesignReassignment(selectedOrder)}
            onOpenQuoteAssignment={() => setSemiAdminQuoteAssignment(selectedOrder)}
            onOpenQuoteResponsibilityReassignment={() => setSemiAdminQuoteResponsibilityReassignment(selectedOrder)}
            onOpenQuoteReturn={() => setSemiAdminQuoteReturn({ order: selectedOrder, actionKey: "return_quote_to_design", targetOverride: "designer" })}
            onOpenProductionAssignment={handleOpenSemiAdminProductionAssignment}
            currentUserId={authUser?.id}
            busy={semiAdminOperationLoading}
          />
        ) : null}
      />
      <ReturnToCashierModal
        open={!!returningToCashier}
        handoff={returningToCashier}
        order={selectedOrder}
        onClose={() => setReturningToCashier(null)}
        onConfirm={handleReturnToCashier}
        loading={returningToCashierLoading}
      />
      <AssignModal
        open={!!sendingToDesigner}
        onClose={() => setSendingToDesigner(null)}
        order={sendingToDesigner}
        role="designer"
        allowSelfAssignment={isSemiAdmin}
        currentUserId={isSemiAdmin ? authUser?.id : ""}
        currentResponsibleId={sendingToDesigner?.designer_id || ""}
        onConfirm={handleConfirmSendToDesigner}
        loading={sendingLoading}
      />
      <AssignModal
        open={!!semiAdminDesignReassignment}
        onClose={() => setSemiAdminDesignReassignment(null)}
        order={semiAdminDesignReassignment}
        role="designer"
        allowSelfAssignment
        currentUserId={authUser?.id || ""}
        currentResponsibleId={semiAdminDesignReassignment?.designer_id || ""}
        defaultUserId={semiAdminDesignReassignment?.designer_id || ""}
        title="Reasignar responsabilidad de Diseño"
        description="Selecciona el diseñador responsable de esta orden."
        onConfirm={handleConfirmSemiAdminDesignReassignment}
        loading={semiAdminOperationLoading}
      />
      <ProductionAssignmentModal
        open={!!semiAdminProductionOrder}
        order={semiAdminProductionOrder}
        loading={semiAdminOperationLoading}
        onClose={() => setSemiAdminProductionOrder(null)}
        onConfirm={handleConfirmSemiAdminProductionAssignment}
      />
      <ProductionAssignmentModal
        open={!!sellerProductionOrder}
        order={sellerProductionOrder}
        loading={sellerProductionSaving}
        onClose={() => setSellerProductionOrder(null)}
        onConfirm={handleConfirmSellerProductionAssignment}
      />
      <ReturnToDesignerModal
        open={!!semiAdminQuoteReturn}
        onClose={() => { if (!semiAdminOperationLoading) setSemiAdminQuoteReturn(null); }}
        onConfirm={handleConfirmSemiAdminQuoteReturn}
        order={semiAdminQuoteReturn?.order}
        loading={semiAdminOperationLoading}
        targetOverride={semiAdminQuoteReturn?.targetOverride || "designer"}
        minReasonLength={10}
      />
      <AssignModal
        open={!!sendingToQuotation}
        onClose={() => setSendingToQuotation(null)}
        order={sendingToQuotation}
        role="quote"
        filterActive={isSemiAdmin}
        defaultUserId={isOrderReturned(sendingToQuotation) ? (sendingToQuotation?.quote_id || "") : ""}
        onConfirm={handleConfirmSendToQuotation}
        loading={sendingLoading}
      />
      <AssignModal
        open={!!semiAdminQuoteAssignment}
        onClose={() => setSemiAdminQuoteAssignment(null)}
        order={semiAdminQuoteAssignment}
        role="quote"
        filterActive
        allowSelfAssignment
        currentUserId={authUser?.id || ""}
        title="Enviar a Caja"
        description="Selecciona el responsable de Caja que recibirá la orden."
        onConfirm={handleConfirmSemiAdminQuoteAssignment}
        loading={semiAdminOperationLoading}
      />
      <AssignModal
        open={!!semiAdminQuoteResponsibilityReassignment}
        onClose={() => setSemiAdminQuoteResponsibilityReassignment(null)}
        order={semiAdminQuoteResponsibilityReassignment}
        role="quote"
        filterActive
        allowSelfAssignment
        currentUserId={authUser?.id || ""}
        currentResponsibleId={semiAdminQuoteResponsibilityReassignment?.quote_id || ""}
        defaultUserId={semiAdminQuoteResponsibilityReassignment?.quote_id || ""}
        title="Cambiar responsable de Caja / Cotización"
        description="Selecciona quién cobra esta orden: Caja o un Semi-Administrador."
        onConfirm={handleConfirmSemiAdminQuoteResponsibilityReassignment}
        loading={semiAdminOperationLoading}
      />
      <StageTakeoverReasonModal
        open={!!semiAdminStageTakeover}
        stage={semiAdminStageTakeover?.stage}
        order={semiAdminStageTakeover?.order}
        onClose={() => { if (!semiAdminOperationLoading) setSemiAdminStageTakeover(null); }}
        onConfirm={handleConfirmSemiAdminStageTakeover}
        loading={semiAdminOperationLoading}
      />
      <CancelOrderModal open={!!cancelingOrder} onClose={() => setCancelingOrder(null)} order={cancelingOrder} onConfirm={handleConfirmCancel} loading={cancelLoading} minReasonLength={isSemiAdmin ? SEMI_ADMIN_MIN_REASON_LENGTH : 1} />
      <ArchiveOrderModal open={!!archivingOrder} onClose={() => setArchivingOrder(null)} order={archivingOrder} onConfirm={handleConfirmArchiveOrder} loading={archiveLoading} />
      
      <CreateClientModal
        open={showNewClientModal}
        onClose={() => setShowNewClientModal(false)}
        onCreated={handleNewClientCreated}
        supabase={supabase}
        userId={user?.id}
        createWithSemiAdminCommand={isSemiAdmin}
      />

      {toastMsg && (
        <div className={`ps-toast ps-toast--${toastMsg.type}`} role="status">
          <div className="ps-toast-icon">
            {toastMsg.type === "success" ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            )}
          </div>
          <span className="ps-toast-message">{toastMsg.message}</span>
        </div>
      )}
    </div>
  );
}
