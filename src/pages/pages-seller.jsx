import { useState, useEffect, useMemo, useRef, useCallback, useId } from "react";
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
import {
  canArchiveOrder,
} from "../utils/archive";
import { StatusBadge as SharedStatusBadge, PaymentBadge } from "../components/ui/Badge";
import { AssignModal } from "../components/ui/AssignModal";
import { Pagination } from "../components/ui/Pagination";
import {
  ORDER_STATUS,
  isPaymentCredit,
  isPaymentPaid,
  isPaymentPartial,
  isPaymentProductionEligible,
  PAYMENT_COLORS,
  STATUS_OPTIONS,
  ARCHIVE_MODULES,
  getOrderStatusConfig,
  isOrderStatus,
  isOrderStatusIn,
} from "../utils/constants";
import { useAuth } from "../hooks/useAuth";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import { applyOrdersSnapshot } from "../utils/orderRealtime";
import NotificationCenter from "../components/NotificationCenter";
import SharedCreateOrderModal, { Modal } from "../components/orders/CreateOrderModal";
import SharedEditOrderModal from "../components/orders/EditOrderModal";
import SharedOrderDetailModal from "../components/orders/OrderDetailModal";
import SellerOrderDetail from "../components/orders/SellerOrderDetail";
import SemiAdminOperationalPanel from "../components/orders/SemiAdminOperationalPanel";
import ProductionAssignmentModal from "../components/orders/ProductionAssignmentModal";
import ReturnToDesignerModal from "../components/orders/ReturnToDesignerModal";
import StageTakeoverReasonModal from "../components/orders/StageTakeoverReasonModal";
import { needsStageTakeoverReason } from "../utils/semiAdminStageTakeover";
import OrderReviewBadge from "../components/orders/OrderReviewBadge";
import OrderAssignmentAction from "../components/orders/OrderAssignmentAction";
import { loadClients, searchClients } from "../utils/clients";
import { adminApiFetch } from "../utils/adminApi";
import { getAvatarInitials } from "../utils/avatar-initials";
import ReturnToCashierModal from "../components/orders/ReturnToCashierModal";
import WorkbenchTopbar from "../components/workbench/WorkbenchTopbar";
import WorkbenchFilters from "../components/workbench/WorkbenchFilters";
import OrderWorkbenchCard, { WorkbenchCardActions, WorkbenchCardField, WorkbenchCreateTile } from "../components/workbench/OrderWorkbenchCard";
import { WorkbenchMetricCard, WorkbenchOrderCardsSkeleton, WorkbenchOrdersLoadError } from "../components/workbench/WorkbenchPrimitives";
import { DesignerQuickFilter } from "../components/orders/DesignerOrderTypeFilter";
import { PAYMENT_STATUS, toDisplayDate } from "../utils/constants";
import { BUSINESS_TIME_ZONE } from "../utils/businessTimeZone";
import { buildProductionCatalogs } from "../utils/production";
import MaterialFormModal from "../components/materials/MaterialFormModal";
import { areOrderTimestampsEquivalent } from "../utils/orderTimestamp";
import { toUserMessage } from "../utils/userFacingError";
import { countDesignerGridColumns } from "../utils/designerCardPagination";

export { default as OrderDetailModal } from "../components/orders/OrderDetailModal";

const isReturnedOrder = (order) => {
  if (!order || !order.return_reason) return false;
  const validStatuses = order.order_design_type === "EXTERNAL_DESING"
    ? [ORDER_STATUS.PENDING]
    : [ORDER_STATUS.IN_DESIGN];
  return isOrderStatusIn(order.status, validStatuses);
};

const canSellerEditOrder = (order, isSemiAdmin = false) => (
  Boolean(order) &&
  !order.is_archived &&
  !isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE) &&
  (!isSemiAdmin || isOrderStatus(order.status, ORDER_STATUS.PENDING))
);

// Owner decision D3 (2026-12-17): a semi_admin cancels any unpaid order before Production, with a reason.
const SEMI_ADMIN_MIN_REASON_LENGTH = 10;
const isOwnOrder = (order, actorId) => Boolean(actorId) && (order?.seller_id === actorId || order?.created_by === actorId);

const canSemiAdminCancelOrder = (order, actorId) => (
  Boolean(actorId) &&
  Boolean(order) &&
  !order?.is_archived &&
  !isOrderStatus(order?.status, ORDER_STATUS.CANCELLED) &&
  isOrderStatusIn(order?.status, [ORDER_STATUS.PENDING, ORDER_STATUS.IN_DESIGN, ORDER_STATUS.IN_QUOTE]) &&
  String(order?.payment_status || "").trim() === "Pending_Payment"
);

const canCancelOrder = (order, { isSemiAdmin = false, actorId } = {}) => (
  isSemiAdmin
    ? canSemiAdminCancelOrder(order, actorId)
    : Boolean(order) && !isOrderStatus(order.status, ORDER_STATUS.CANCELLED) && !order.is_archived
      && !isPaymentPaid(order.payment_status) && !isPaymentPartial(order.payment_status) && !isPaymentCredit(order.payment_status)
);

const canSellerRouteExternalOrderToProduction = (order, { actorId, isSemiAdmin = false } = {}) => (
  !isSemiAdmin
  && Boolean(actorId)
  && Boolean(order)
  && order.order_design_type === "EXTERNAL_DESING"
  && isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
  && (order.seller_id === actorId || order.created_by === actorId)
  && isPaymentProductionEligible(order.payment_status)
  && Boolean(order.production_authorized_at && order.production_authorized_by)
  && !order.is_archived
  && order.operational_status !== "blocked"
);

const canSellerSendExternalOrderToQuote = (order, { actorId, isSemiAdmin = false } = {}) => (
  !isSemiAdmin
  && Boolean(actorId)
  && order?.order_design_type === "EXTERNAL_DESING"
  && isOrderStatus(order?.status, ORDER_STATUS.PENDING)
  && (order?.seller_id === actorId || order?.created_by === actorId)
  && !order?.is_archived
  && order?.operational_status !== "blocked"
);

const canSellerSendInternalOrderToDesign = (order, { actorId, isSemiAdmin = false } = {}) => (
  !isSemiAdmin
  && Boolean(actorId)
  && order?.order_design_type === "INTERNAL_DESING"
  && isOrderStatus(order?.status, ORDER_STATUS.PENDING)
  && (order?.seller_id === actorId || order?.created_by === actorId)
  && !order?.is_archived
  && order?.operational_status !== "blocked"
);

const isInteractiveOrderRowTarget = (target) => Boolean(
  target?.closest?.("button, a, input, select, textarea, [data-row-action]")
);

const SELLER_HIDDEN_NOTIFICATION_EVENTS = new Set([
  "admin_edited_order",
  "designer_assigned",
  "quote_assigned",
]);

const ACTIVE_WORKFLOW_STATUSES_FOR_SELLER = [
  ORDER_STATUS.IN_DESIGN,
  ORDER_STATUS.IN_QUOTE,
  ORDER_STATUS.IN_PRODUCTION,
  ORDER_STATUS.IN_TERMINATION,
  ORDER_STATUS.IN_DELIVERED,
  ORDER_STATUS.IN_COMPLETED,
  ORDER_STATUS.CANCELLED,
];

const SELLER_ORDER_PAGE_SIZE = 15;
const SELLER_CARD_PAGE_SIZE = 10;
// The card has room for one short word; the table and detail keep the full payment labels.
const SELLER_CARD_PAYMENT_LABELS = {
  [PAYMENT_STATUS.PENDING]: "Pendiente",
  [PAYMENT_STATUS.PAID]: "Pagado",
  [PAYMENT_STATUS.PARTIAL]: "Parcial",
  [PAYMENT_STATUS.CREDIT]: "Crédito",
};

const formatSellerCardCreatedDate = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "Sin fecha";
  return date.toLocaleDateString("es-DO", { day: "2-digit", month: "short", timeZone: BUSINESS_TIME_ZONE });
};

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

const PHONE_PLACEHOLDER = "Seleccionar Cliente";

function OrderLoadingStatus() {
  return <span className="ps-orders-loading-status" role="status" aria-live="polite">Cargando órdenes...</span>;
}

function OrderTableSkeletonRows({ columns, rows }) {
  return Array.from({ length: rows }, (_, rowIndex) => (
    <tr key={`skeleton-${rowIndex}`} className="ps-orders-skeleton-row" aria-hidden="true">
      {Array.from({ length: columns }, (_, columnIndex) => (
        <td key={`skeleton-${rowIndex}-${columnIndex}`}>
          <span className="ps-orders-skeleton-line" />
        </td>
      ))}
    </tr>
  ));
}

function StatusBadge({ status, type = "status", order = null, labelOverride }) {
  if (type === "payment") {
    return <PaymentBadge status={status} className="ps-badge" bordered />;
  }
  return <SharedStatusBadge status={status} className="ps-badge" showDot bordered order={order} labelOverride={labelOverride} />;
}


//OVERLAY DE LOS MODALES, RECIBE PROPS DE CONTROL Y CONTENIDO
// CAMPO DE FORMULARIO QUE RECIBE VALORES
function ReturnedBadge({ compact = false }) {
  return (
    <span className={`ps-returned-badge${compact ? " compact" : ""}`} title="Orden devuelta desde caja">
      Devuelta
    </span>
  );
}

function CancelOrderModal({ open, onClose, onConfirm, order, loading, minReasonLength = 1 }) {
  const [reason, setReason] = useState("");
  const reasonId = useId();

  useEffect(() => {
    if (open) {
      setReason("");
    }
  }, [open]);
  
  const isPaid = isPaymentPaid(order?.payment_status);
  const isPartial = isPaymentPartial(order?.payment_status);
  const isCredit = isPaymentCredit(order?.payment_status);

  return (
    <Modal open={open} onClose={onClose} title="Cancelar orden" hideStripe closeOnEscape={!loading}>
      <div style={{ minWidth: 350, paddingTop: 8 }}>
        {isPaid || isPartial || isCredit ? (
          <>
            <p style={{ fontSize: 14, color: "#991B1B", marginBottom: 16, lineHeight: 1.5, fontWeight: 500 }}>
              No se puede cancelar esta orden
            </p>
            <p style={{ fontSize: 13, color: "#7F1D1D", marginBottom: 20, lineHeight: 1.5 }}>
              {isPartial
                ? "Esta orden tiene pago parcial. No se puede cancelar hasta que esté totalmente pagada."
                : "Esta orden ya fue pagada. No se permite cancelar órdenes con pago confirmado. Si necesitas anularla, contacta a Administración."}
            </p>
            {order && (
              <p style={{ fontSize: 12, color: "#9CA3AF", marginBottom: 16 }}>
                Orden #{order.id?.slice(0, 8)} - {order.client_name}
              </p>
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button 
                className="ps-btn-cancel" 
                onClick={onClose}
              >
                Entendido
              </button>
            </div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 14, color: "#4A5E80", marginBottom: 16, lineHeight: 1.5 }}>
              ¿Seguro que deseas cancelar esta orden?{order && (
                <span style={{ display: "block", marginTop: 8, fontWeight: 500, color: "#0f1e40" }}>
                  Orden #{order.id?.slice(0, 8)} - {order.client_name}
                </span>
              )}
            </p>
            <p style={{ fontSize: 13, color: "#8899B5", marginBottom: 20, lineHeight: 1.5 }}>
              El estado de la orden cambiará a "Cancelada" y esta acción no podrá revertirse fácilmente.
            </p>
            <div style={{ marginBottom: 20 }}>
              <label htmlFor={reasonId} style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#0f1e40", marginBottom: 8 }}>
                Motivo de cancelación
              </label>
              <textarea
                id={reasonId}
                className="ps-form-input textarea"
                placeholder="Describe por qué se cancela esta orden..."
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={loading}
                rows={4}
              />
              {minReasonLength > 1 && (
                <p style={{ margin: "6px 0 0", fontSize: 12, color: "#64748b" }}>
                  Mínimo {minReasonLength} caracteres ({reason.trim().length}/{minReasonLength}). Se avisará al vendedor y a los responsables.
                </p>
              )}
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button 
                className="ps-btn-cancel" 
                onClick={onClose}
                disabled={loading}
              >
                Mantener orden
              </button>
              <button 
                className="ps-btn-submit" 
                onClick={() => onConfirm(reason)}
                disabled={loading || reason.trim().length < Math.max(1, minReasonLength)}
                style={{ background: "#EF4444", border: "1px solid #DC2626" }}
              >
                {loading ? "Cancelando..." : "Sí, cancelar orden"}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

// â”€â”€â”€ ARCHIVAR ORDEN VENTANA DE CONFIRMACION â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// â”€â”€â”€ MAIN PAGE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export default function PageSeller() {
  const navigate = useNavigate();
  const { user: authUser, profile: authProfile, signOut } = useAuth();
  const isSemiAdmin = authProfile?.role === "semi_admin";
  const [orders, setOrders] = useState([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sellerSummary, setSellerSummary] = useState(EMPTY_SELLER_SUMMARY);
  const [ordersError, setOrdersError] = useState(null);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterPayment, setFilterPayment] = useState("all");
  const [filterDate, setFilterDate] = useState("all");
  const [filterClient, setFilterClient] = useState("all");
  const [filterArchive, setFilterArchive] = useState("all");
  const [filterOverdue, setFilterOverdue] = useState("all");
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState("cards");
  const [cardGridColumns, setCardGridColumns] = useState(1);
  const cardGridRef = useRef(null);
  const previousCardGridColumnsRef = useRef(1);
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
    toastTimeoutRef.current = setTimeout(() => setToastMsg(null), 1500);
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

  const fetchOrders = useCallback(async ({
    nextPage = page,
    includeDashboard = true,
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
      const isReturnedFilter = filterArchive === "returned";
      const responsiveSemiAdminCards = isSemiAdmin && viewMode === "cards";
      const dashboardEligible = !isReturnedFilter
        && nextPage === 1
        && !debouncedSearch
        && filterStatus === "all"
        && filterPayment === "all"
        && filterClient === "all"
        && filterDate === "all"
        && filterOverdue !== "overdue";
      const includeDashboardRequest = includeDashboard && dashboardEligible;
      const result = await runSellerOrderAction("list", {
        page: nextPage,
        ...(responsiveSemiAdminCards
          ? {
              responsiveCardPagination: true,
              columns: cardGridColumns,
            }
          : {
              pageSize: isReturnedFilter ? 500 : (viewMode === "cards" ? SELLER_CARD_PAGE_SIZE : SELLER_ORDER_PAGE_SIZE),
            }),
        returned: responsiveSemiAdminCards && isReturnedFilter,
        search: debouncedSearch,
        status: filterStatus,
        paymentStatus: filterPayment,
        clientId: filterClient,
        archive: responsiveSemiAdminCards && isReturnedFilter ? "all" : (isReturnedFilter ? "all" : filterArchive),
        dateFilter: filterDate,
        overdue: filterOverdue === "overdue",
        includeDashboard: includeDashboardRequest,
      });

      if (requestId !== ordersRequestIdRef.current) return;
      setOrdersError(null);
      setOrdersLoaded(true);

      const rawOrders = Array.isArray(result?.orders) ? result.orders : [];
      const nextOrders = isReturnedFilter && !responsiveSemiAdminCards
        ? rawOrders.filter(o => isReturnedOrder(o))
        : rawOrders;
      const filteredTotal = isReturnedFilter && !responsiveSemiAdminCards
        ? nextOrders.length
        : (Number(result?.total) || 0);
      const resolvedTotalPages = isReturnedFilter && !responsiveSemiAdminCards
        ? Math.max(Math.ceil(nextOrders.length / (viewMode === "cards" ? SELLER_CARD_PAGE_SIZE : SELLER_ORDER_PAGE_SIZE)), 1)
        : Math.max(Number(result?.totalPages) || 1, 1);

      if (nextPage > resolvedTotalPages) {
        setPage(resolvedTotalPages);
        return;
      }

      applyOrdersSnapshot({
        orders: nextOrders,
        setOrders,
        setSelectedOrder,
        preserveMissingOpenOrders: silent,
      });
      setSemiAdminOperationalCatalogs(isSemiAdmin && result?.operational_catalogs && typeof result.operational_catalogs === "object"
        ? result.operational_catalogs
        : {});
      setOrdersTotal(filteredTotal);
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
        setOrdersError(error?.message || "No se pudieron cargar las ordenes.");
        showToast(toUserMessage(error, "No se pudieron cargar las ordenes", { context: "pages-seller" }).message, "error");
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
    filterArchive,
    filterClient,
    filterDate,
    filterPayment,
    filterStatus,
    filterOverdue,
    page,
    cardGridColumns,
    runSellerOrderAction,
    viewMode,
    showToast,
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

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filterDate, filterStatus, filterPayment, filterClient, filterArchive, filterOverdue]);

  useEffect(() => {
    setPage(1);
  }, [viewMode]);

  useEffect(() => {
    fetchOrders({ nextPage: page, includeDashboard: true });
  }, [fetchOrders, page]);

  useEffect(() => {
    if (!isSemiAdmin || viewMode !== "cards") return undefined;
    const grid = cardGridRef.current;
    if (!grid) return undefined;

    const updateColumnCount = () => {
      const columns = countDesignerGridColumns(window.getComputedStyle(grid).gridTemplateColumns);
      if (columns > 0) setCardGridColumns((current) => current === columns ? current : columns);
    };

    updateColumnCount();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateColumnCount);
      return () => window.removeEventListener("resize", updateColumnCount);
    }
    const observer = new ResizeObserver(updateColumnCount);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [isSemiAdmin, viewMode]);

  useEffect(() => {
    if (!isSemiAdmin || viewMode !== "cards") return;
    if (previousCardGridColumnsRef.current === cardGridColumns) return;
    previousCardGridColumnsRef.current = cardGridColumns;
    setPage((currentPage) => currentPage > totalPages ? totalPages : currentPage);
  }, [cardGridColumns, isSemiAdmin, totalPages, viewMode]);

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
    await fetchOrders({ nextPage: page, includeDashboard: true, silent: true });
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
    if (!canCancelOrder(order, { isSemiAdmin, actorId: authUser?.id })) {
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
    if (!canCancelOrder(cancelingOrder, { isSemiAdmin, actorId: authUser?.id })) {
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
      await fetchOrders({ nextPage: page, includeDashboard: true, silent: true });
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
        await fetchOrders({ nextPage: page, includeDashboard: true, silent: true });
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
            fetchOrders({ nextPage: page, includeDashboard: true, silent: true }),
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

  const getSemiAdminRowActions = (order) => {
    if (!isSemiAdmin || !order?.id) return [];
    const catalog = semiAdminOperationalCatalogs[order.id];
    if (!catalog || !areOrderTimestampsEquivalent(catalog.order_updated_at, order.updated_at)) return [];
    return Array.isArray(catalog.actions) ? catalog.actions : [];
  };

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

  const renderSemiAdminRowActions = (order, variant = "table") => {
    if (!isSemiAdmin) return null;
    const actionIcons = {
      send_to_designer: Icons.Brush,
      send_to_quote: Icons.Send,
      send_design_to_quote: Icons.Send,
      route_production: Icons.Package,
      return_design_to_sales: Icons.ArrowLeft,
      return_quote_to_previous_stage: Icons.ArrowLeft,
    };
    const actions = getSemiAdminRowActions(order)
      .filter((action) => Object.prototype.hasOwnProperty.call(actionIcons, action.key));
    if (!actions.length) return null;
    return (
      <div className={`semi-admin-direct-actions semi-admin-direct-actions--${variant}`} data-row-action>
        {actions.map((action) => {
          const Icon = actionIcons[action.key];
          const paletteKey = action.key === "send_design_to_quote"
            ? "send_to_quote"
            : action.key === "return_design_to_sales"
              ? "send_to_designer"
              : action.key === "return_quote_to_previous_stage"
                ? (action.target_stage === "sales" ? "send_to_quote" : "send_to_designer")
                : action.key;
          return (
            <button
              key={`${order.id}-${action.key}`}
              type="button"
              className={`${variant === "card" ? "card-action-btn" : "table-action-btn"} semi-admin-direct-action semi-admin-direct-action--${action.key} semi-admin-direct-action--${paletteKey}`}
              onClick={(event) => {
                event.stopPropagation();
                void handleOpenSemiAdminRowAction(action, order);
              }}
              disabled={semiAdminOperationLoading}
              title={action.title}
              aria-label={action.title}
              data-row-action
            >
              <Icon aria-hidden="true" />
            </button>
          );
        })}
      </div>
    );
  };

  const canSellerRouteToProduction = canSellerRouteExternalOrderToProduction(selectedOrder, {
    actorId: authUser?.id,
    isSemiAdmin,
  });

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

  const handleSellerOrderRowClick = useCallback((event, order) => {
    if (isInteractiveOrderRowTarget(event.target)) return;
    handleViewOrder(order);
  }, [handleViewOrder]);

  const handleSellerOrderRowKeyDown = useCallback((event, order) => {
    if (!["Enter", " "].includes(event.key)) return;
    if (isInteractiveOrderRowTarget(event.target)) return;
    event.preventDefault();
    handleViewOrder(order);
  }, [handleViewOrder]);

  // â”€â”€ Enviar a DiseÃ±o â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSendToDesigner = (order) => {
    setSendingToDesigner(order);
  };

  // â”€â”€ Enviar a CotizaciÃ³n (DiseÃ±o Externo) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleSendToQuotation = (order) => {
    setSelectedOrder(null);
    setSendingToQuotation(order);
  };

  const renderSellerExternalQuoteAction = (order, variant = "table") => {
    if (!canSellerSendExternalOrderToQuote(order, { actorId: authUser?.id, isSemiAdmin })) return null;
    return (
      <button
        className={variant === "card" ? "card-action-btn send-icon" : "table-action-btn quote"}
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          handleSendToQuotation(order);
        }}
        title="Enviar a Caja"
        aria-label="Enviar a Caja"
      >
        <Icons.Send />
      </button>
    );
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
      await fetchOrders({ nextPage: page, includeDashboard: true, silent: true });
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
      fetchOrders({ nextPage: page, includeDashboard: true, silent: true }),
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
      await fetchOrders({ nextPage: page, includeDashboard: true, silent: true });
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

    await fetchOrders({ nextPage: page, includeDashboard: true, silent: true });
  }, [editingOrder?.id, fetchOrders, page, runSellerOrderAction]);

  const handleSemiAdminAssetSaved = useCallback(() => {
    showToast("Archivo agregado correctamente.", "success");
  }, [showToast]);

  // â”€â”€ Funcion para archivar orden â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleArchiveOrder = (order) => {
    if (!canArchiveOrder(order, ARCHIVE_MODULES.SELLER, user?.id)) return;
    // Owner decision D4: a semi_admin archives only its own orders.
    if (isSemiAdmin && !isOwnOrder(order, authUser?.id)) return;
    setArchivingOrder(order);
  }
 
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
      await fetchOrders({ nextPage: page, includeDashboard: true, silent: true });
      setArchivingOrder(null);
    } catch (error) {
      showToast(toUserMessage(error, "Error al archivar la orden", { context: "pages-seller" }).message, "error");
    } finally {
      setArchiveLoading(false);
    }
  };

  // â”€â”€ Metrics Values â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const safePage = Math.min(page, totalPages);
  // The summary covers the whole inbox. The list only contains one page.
  const displayCount = (value) => (ordersLoaded && !ordersError && sellerSummary.complete !== false ? value : "—");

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
  const sellerFiltersActive = [search, filterStatus !== "all", filterPayment !== "all", filterClient !== "all", filterDate !== "all", filterArchive !== "all", filterOverdue !== "all"].filter(Boolean).length > 0;
  const resetSellerFilters = () => { setSearch(""); setFilterStatus("all"); setFilterPayment("all"); setFilterClient("all"); setFilterDate("all"); setFilterArchive("all"); setFilterOverdue("all"); setPage(1); };
  const sellerWorkbenchTitle = filterArchive === "all" ? "Todas las órdenes" : filterArchive === "archived" ? "Órdenes archivadas" : filterArchive === "returned" ? "Órdenes devueltas" : "Órdenes activas";
  // Stage 1B: the same four compact metrics as the Designer, with the seller's own numbers.
  const sellerMetrics = [
    { icon: <Icons.Package />, label: "Pendientes", value: displayCount(sellerSummary.pending), sub: "Por enviar a Diseño o Caja", accentIdx: 0 },
    { icon: <Icons.Edit />, label: "En diseño", value: displayCount(sellerSummary.inDesign), sub: "En manos de Diseño", accentIdx: 1 },
    { icon: <Icons.Money />, label: "En caja", value: displayCount(sellerSummary.inQuote), sub: "En gestión de Caja", accentIdx: 3 },
    { icon: <Icons.ArrowLeft />, label: "Devueltas", value: displayCount(sellerSummary.returned), sub: "Requieren corrección", accentIdx: 2 },
  ];

  return (
    // Stage 1B of plan 20261216-seller-semiadmin-admin-modules: Sales uses the Designer's workbench (top bar, compact
    // metrics, filter card, cards) instead of the sidebar layout. Data, permissions and actions are unchanged.
    <div className="pd-root ps-seller-workbench">
      <div className="pd-main-wrap">
        <WorkbenchTopbar
          title={`${sellerModuleTitle} — ${sellerDisplayName}`}
          dateLabel={sellerTodayLabel}
          onNewOrder={() => setShowCreate(true)}
          onRefresh={() => fetchOrders({ nextPage: page, includeDashboard: true })}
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

        <main className="pd-main-content">
          {/* Like the Designer, Sales has a single orders view: notifications live in the bell, with no separate
              notifications or profile screens (owner decision, 2026-12-16). */}
          <>
              <div className="pd-metrics" aria-busy={!ordersLoaded}>
                {!ordersLoaded && <span className="pd-sr-only" role="status" aria-live="polite">Cargando métricas de órdenes...</span>}
                {sellerMetrics.map((metric) => <WorkbenchMetricCard key={metric.label} {...metric} />)}
              </div>

              <section className="pq-section pd-dashboard-orders">
                <WorkbenchFilters
                  search={search}
                  onSearchChange={setSearch}
                  searchPlaceholder="Buscar por cliente, descripción o ID..."
                  resultCount={!ordersLoaded || ordersError ? 0 : ordersTotal}
                  showClear={sellerFiltersActive}
                  onClear={resetSellerFilters}
                  categories={[
                    { id: "all", label: "Todas", icon: Icons.Clipboard, count: sellerSummary.total ?? "—" },
                    { id: "active", label: "Activas", icon: Icons.Package, count: displayCount(sellerSummary.unarchived) },
                    { id: "archived", label: "Archivadas", icon: Icons.Archive, count: sellerSummary.total == null ? "—" : displayCount(sellerSummary.total - sellerSummary.unarchived) },
                    { id: "returned", label: "Devueltas", icon: Icons.ArrowLeft, count: displayCount(sellerSummary.returned) },
                  ]}
                  activeCategory={filterArchive}
                  onCategoryChange={(category) => { setFilterArchive(category); setPage(1); }}
                  countsPending={!ordersLoaded}
                  countsFailed={Boolean(ordersError)}
                >
                  <DesignerQuickFilter
                    prefix="Estado"
                    heading="Estado de la orden"
                    options={[
                      { value: "all", label: "Todos los estados", triggerLabel: "Todos" },
                      ...STATUS_OPTIONS.map((status) => ({ value: status, label: getOrderStatusConfig(status).label })),
                    ]}
                    value={filterStatus}
                    onChange={setFilterStatus}
                  />
                  <DesignerQuickFilter
                    prefix="Pago"
                    heading="Estado del pago"
                    icon={Icons.Money}
                    options={[
                      { value: "all", label: "Todos los pagos", triggerLabel: "Todos" },
                      ...Object.entries(PAYMENT_COLORS).map(([value, option]) => ({ value, label: option.label })),
                    ]}
                    value={filterPayment}
                    onChange={setFilterPayment}
                  />
                  <DesignerQuickFilter
                    prefix="Cliente"
                    heading="Filtrar por cliente"
                    description="Selecciona un cliente registrado"
                    icon={Icons.Users}
                    options={[
                      { value: "all", label: "Todos los clientes", triggerLabel: "Todos" },
                      ...clients.map((client) => ({ value: client.id, label: client.name })),
                    ]}
                    value={filterClient}
                    onChange={setFilterClient}
                    scrollable
                  />
                  <DesignerQuickFilter
                    prefix="Fecha"
                    heading="Fecha de creación"
                    icon={Icons.Calendar}
                    options={[
                      { value: "all", label: "Todas las fechas", triggerLabel: "Todas" },
                      { value: "today", label: "Hoy" },
                      { value: "yesterday", label: "Ayer" },
                      { value: "3days", label: "Últimos 3 días" },
                      { value: "7days", label: "Últimos 7 días" },
                      { value: "thismonth", label: "Este mes" },
                      { value: "thisyear", label: "Este año" },
                    ]}
                    value={filterDate}
                    onChange={setFilterDate}
                  />
                  <DesignerQuickFilter
                    prefix="Entrega"
                    heading="Fecha de entrega"
                    icon={Icons.AlertCircle}
                    options={[
                      { value: "all", label: "Todas las fechas", triggerLabel: "Todas" },
                      { value: "overdue", label: "Atrasadas" },
                    ]}
                    value={filterOverdue}
                    onChange={setFilterOverdue}
                  />
                </WorkbenchFilters>

                <div className={`pp-workbench-panel${viewMode === "cards" ? " pp-workbench-panel--cards" : ""}`}>
                  <div className="pp-workbench-heading">
                    <div>
                      <span className="pp-workbench-kicker">Bandeja de trabajo</span>
                      <h3>{sellerWorkbenchTitle}</h3>
                    </div>
                    <div className="pp-workbench-view-toggle">
                      <button type="button" onClick={() => setViewMode("table")} className={viewMode === "table" ? "active" : ""} title="Vista de tabla" aria-label="Vista de tabla" aria-pressed={viewMode === "table"}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
                      </button>
                      <button type="button" onClick={() => setViewMode("cards")} className={viewMode === "cards" ? "active" : ""} title="Vista de tarjetas" aria-label="Vista de tarjetas" aria-pressed={viewMode === "cards"}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                      </button>
                    </div>
                  </div>

                  <div className="pp-workbench-body">
                  <div className={`ps-panel${viewMode === "cards" ? " ps-panel--transparent" : ""}`}>
                    {viewMode === "table" ? (
                  <div className="ps-table-wrap" aria-busy={loading}>
                    {loading && <OrderLoadingStatus />}
                    <table className="ps-table">
                      <thead><tr>{["Cliente", "Facturación", "Estado", "Pago", "Tipo", "Fecha", "Acciones"].map(h => <th key={h}>{h}</th>)}</tr></thead>
                      <tbody>
                        {loading ? (
                          <OrderTableSkeletonRows columns={7} rows={SELLER_ORDER_PAGE_SIZE} />
                        ) : ordersError ? (
                          <tr>
                            <td colSpan={7} className="ps-table-empty">
                              <div className="acm-empty-state">
                                <Icons.AlertCircle />
                                <strong>No se pudieron cargar las órdenes</strong>
                                <span>{ordersError}</span>
                              </div>
                            </td>
                          </tr>
                        ) : orders.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="ps-table-empty">
                              <div className="acm-empty-state">
                                <Icons.Package />
                                <strong>No hay órdenes disponibles</strong>
                                <span>{search || filterStatus !== "all" || filterPayment !== "all" || filterClient !== "all" || filterDate !== "all" || filterArchive !== "all" || filterOverdue !== "all"
                                  ? "Prueba con otros filtros o limpia la búsqueda."
                                  : "Las órdenes que crees aparecerán aquí."}</span>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          orders.map(o => (
                            <tr
                              key={o.id}
                              className="row-hover ps-order-row"
                              tabIndex={0}
                              onClick={(event) => handleSellerOrderRowClick(event, o)}
                              onKeyDown={(event) => handleSellerOrderRowKeyDown(event, o)}
                              aria-label={`Ver detalles de la orden ${o.id?.slice(0, 8) || ""} de ${o.client_name || "cliente sin nombre"}`}
                            >
                              <td className="td-pad td-name">
                                <div className="ps-client-cell">
                                  <span className="acm-avatar acm-avatar-small">{getAvatarInitials(o.client_name)}</span>
                                  <span className="ps-client-cell-main">
                                    <strong title={o.client_name || "Sin cliente"}>{o.client_name || "Sin cliente"}</strong>
                                    <span className="ps-client-cell-badges">
                                      <OrderReviewBadge review={pendingOrderReviews[o.id]} />
                                      {isReturnedOrder(o) && <ReturnedBadge compact />}
                                      {isOrderStatus(o.status, ORDER_STATUS.IN_QUOTE) && o.production_authorized_at && <span className="acm-badge success" title="Autorizada por Caja o Administración">Lista para enviar</span>}
                                    </span>
                                  </span>
                                </div>
                              </td>
                            <td className="td-pad td-invoice" title={o.invoice_number || "---"}>{o.invoice_number ? <span className="td-invoice-badge">{o.invoice_number}</span> : "---"}</td>
                              <td className="td-pad"><StatusBadge status={o.status} order={o} labelOverride={isSemiAdmin && o.status === ORDER_STATUS.IN_COMPLETED ? "Lista para entregar" : undefined} /></td>
                              <td className="td-pad"><StatusBadge status={o.payment_status} type="payment" /></td>
                              <td className="td-pad">
                                {o.order_type === "orden 911"
                                  ? <span className="ps-badge" style={{ background: "#FEF2F2", color: "#991B1B", border: "1px solid #EF444420" }}>911</span>
                                  : <span className="ps-badge" style={{ background: "#E8EDF8", color: "#0f1e40", border: "1px solid #0f1e4020" }}>Normal</span>
                                }
                              </td>
                              <td className="td-pad td-date">{new Date(o.created_at).toLocaleDateString("es-DO", { day: "2-digit", month: "short" })}</td>
                              <td className="td-pad td-actions" data-row-action>
                                <div className="table-actions" data-row-action>
                                  <button className="table-action-btn view" onClick={() => handleViewOrder(o)} title="Ver detalles">
                                    <Icons.Eye />
                                  </button>
                                  {renderSemiAdminRowActions(o)}
                                  {canSellerSendInternalOrderToDesign(o, { actorId: authUser?.id, isSemiAdmin }) && (
                                    <button className="table-action-btn design" onClick={e => { e.stopPropagation(); setSendingToDesigner(o); }} title="Enviar a Diseño" aria-label="Enviar a Diseño"><Icons.Brush /></button>
                                  )}
                                  {renderSellerExternalQuoteAction(o)}
                                  {canSellerRouteExternalOrderToProduction(o, { actorId: authUser?.id, isSemiAdmin }) && (
                                    <button
                                      className="table-action-btn production"
                                      onClick={e => { e.stopPropagation(); handleOpenSellerProductionAssignment(o); }}
                                      title="Enviar a producción"
                                      aria-label="Enviar a producción"
                                    >
                                      <Icons.Send />
                                    </button>
                                  )}
                                  {canSellerEditOrder(o, isSemiAdmin) && (
                                    <button className="table-action-btn edit" onClick={() => handleEditOrder(o)} title="Editar orden">
                                      <Icons.Edit />
                                    </button>
                                  )}
                                  {canCancelOrder(o, { isSemiAdmin, actorId: authUser?.id }) && (
                                    <button 
                                      className="table-action-btn cancel" 
                                      onClick={() => handleCancelOrder(o)} 
                                      title="Cancelar orden"
                                    >
                                      <Icons.Trash />
                                    </button>
                                  )}
                                  {canArchiveOrder(o, ARCHIVE_MODULES.SELLER, user?.id) && (!isSemiAdmin || isOwnOrder(o, authUser?.id)) ? (
                                    <button 
                                      className="table-action-btn archive"
                                      onClick={() => handleArchiveOrder(o)}
                                      title="Archivar orden"
                                    >
                                      <Icons.Archived />
                                    </button>
                                  ) : o.is_archived ? (
                                    <button 
                                      className="table-action-btn archive"
                                      title="Orden archivada"
                                      disabled
                                    >
                                      <Icons.Check />
                                    </button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                    ) : loading ? (
                      <WorkbenchOrderCardsSkeleton count={SELLER_CARD_PAGE_SIZE} />
                    ) : ordersError ? (
                      <WorkbenchOrdersLoadError onRetry={() => fetchOrders({ nextPage: page, includeDashboard: true })} />
                    ) : (
                      <div className="ps-cards-grid" ref={cardGridRef}>
                        {(!isSemiAdmin || page === 1) && <WorkbenchCreateTile onCreate={() => setShowCreate(true)} />}
                        {orders.length === 0 && (
                          <p className="ps-table-empty ps-order-cards-empty">
                            {sellerFiltersActive ? "No hay órdenes que coincidan con los filtros." : "Las órdenes que crees aparecerán aquí."}
                          </p>
                        )}
                        {orders.map((o) => {
                          const isUrgent = String(o.order_type || "").toLowerCase().includes("911");
                          return (
                            <OrderWorkbenchCard
                              key={o.id}
                              order={o}
                              onOpen={() => handleViewOrder(o)}
                              orderType={isUrgent ? "911" : "normal"}
                              statusLabel={isSemiAdmin && o.status === ORDER_STATUS.IN_COMPLETED ? "Lista para entregar" : undefined}
                              badges={(
                                <>
                                  {isReturnedOrder(o) && <ReturnedBadge compact />}
                                  <OrderReviewBadge review={pendingOrderReviews[o.id]} />
                                  {isOrderStatus(o.status, ORDER_STATUS.IN_QUOTE) && o.production_authorized_at && <span className="acm-badge success" title="Autorizada por Caja o Administración">Lista para enviar</span>}
                                </>
                              )}
                              fields={(
                                <>
                                  <WorkbenchCardField icon={Icons.Clock} label="Creada">
                                    <span className="ps-order-card-value">{formatSellerCardCreatedDate(o.created_at)}</span>
                                  </WorkbenchCardField>
                                  <WorkbenchCardField icon={Icons.Package} label="Tipo">
                                    {isUrgent
                                      ? <span className="acm-badge danger">911</span>
                                      : <span className="acm-badge neutral">Normal</span>}
                                  </WorkbenchCardField>
                                  <WorkbenchCardField icon={Icons.Money} label="Pago">
                                    <PaymentBadge status={o.payment_status} className="acm-badge" bordered labelOverride={SELLER_CARD_PAYMENT_LABELS[o.payment_status]} />
                                  </WorkbenchCardField>
                                  <WorkbenchCardField icon={Icons.Calendar} label="Entrega">
                                    <span className="ps-order-card-value">
                                      {o.delivery_date ? toDisplayDate(o.delivery_date).toLocaleDateString("es-DO") : "Por definir"}
                                    </span>
                                  </WorkbenchCardField>
                                </>
                              )}
                              actions={(
                                <WorkbenchCardActions onView={() => handleViewOrder(o)}>
                                  {renderSemiAdminRowActions(o, "card")}
                                  {canSellerSendInternalOrderToDesign(o, { actorId: authUser?.id, isSemiAdmin }) && (
                                    <button className="card-action-btn design" type="button" onClick={(event) => { event.stopPropagation(); setSendingToDesigner(o); }} title="Enviar a Diseño" aria-label="Enviar a Diseño"><Icons.Brush /></button>
                                  )}
                                  {renderSellerExternalQuoteAction(o, "card")}
                                  {canSellerRouteExternalOrderToProduction(o, { actorId: authUser?.id, isSemiAdmin }) && (
                                    <button className="card-action-btn production" type="button" onClick={(event) => { event.stopPropagation(); handleOpenSellerProductionAssignment(o); }} title="Enviar a producción" aria-label="Enviar a producción"><Icons.Send /></button>
                                  )}
                                  {canSellerEditOrder(o, isSemiAdmin) && (
                                    <button className="card-action-btn edit" type="button" onClick={(event) => { event.stopPropagation(); handleEditOrder(o); }} title="Editar orden" aria-label="Editar orden"><Icons.Edit /></button>
                                  )}
                                  {canCancelOrder(o, { isSemiAdmin, actorId: authUser?.id }) && (
                                    <button className="card-action-btn cancel" type="button" onClick={(event) => { event.stopPropagation(); handleCancelOrder(o); }} title="Cancelar orden" aria-label="Cancelar orden"><Icons.Trash /></button>
                                  )}
                                  {canArchiveOrder(o, ARCHIVE_MODULES.SELLER, user?.id) && (!isSemiAdmin || isOwnOrder(o, authUser?.id)) ? (
                                    <button className="card-action-btn archive" type="button" onClick={(event) => { event.stopPropagation(); handleArchiveOrder(o); }} title="Archivar" aria-label="Archivar orden"><Icons.Archived /></button>
                                  ) : o.is_archived ? (
                                    <button className="card-action-btn archive" type="button" disabled title="Orden archivada" aria-label="Orden archivada"><Icons.Archived /></button>
                                  ) : null}
                                </WorkbenchCardActions>
                              )}
                            />
                          );
                        })}
                      </div>
                    )}
                    <div className="pd-card-pagination"><Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} /></div>
                  </div>
                  </div>
                </div>
              </section>
          </>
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
          await fetchOrders({ nextPage: 1, includeDashboard: true });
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
        defaultUserId={isReturnedOrder(sendingToQuotation) ? (sendingToQuotation?.quote_id || "") : ""}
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
        <div className="ps-toast">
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
