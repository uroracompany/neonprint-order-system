import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Logo from "../assets/images/logo-neonprint.jpg";
import { useNavigate } from "react-router-dom";
import { useOrderDeepLink } from "../hooks/useOrderDeepLink";
import { supabase } from "../../supabaseClient";
import { listProfileNames } from "../services/profilesService";
import { uploadOrderAsset, buildPaymentReceiptPath } from "../utils/uploadOrderAsset";
import { validateReceiptFile } from "../utils/receiptValidation";
import { Icons } from "../utils/icons";
import { StatusBadge, PaymentBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { ClientFilterSelect, ClientSelect } from "../components/ui/ClientCombobox";
import DesignerOrderTypeFilter, { DesignerQuickFilter } from "../components/orders/DesignerOrderTypeFilter";
import SettleCreditModal from "../components/ui/SettleCreditModal";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAYMENT_COLORS,
  normalizePaymentStatus,
  QUOTE_ASSIGNMENT_FIELDS,
  STATUS_OPTIONS,
  ARCHIVE_MODULES,
  getOrderStatusConfig,
  isPaymentCredit,
  isPaymentPaid,
  isPaymentPartial,
  isPaymentProductionEligible,
  isOrderStatus,
  isOrderStatusIn,
  formatDate,
  getPaymentStatusLabel,
  getOrderOriginLabel,
} from "../utils/constants";
import { requiresOrderAssetGateway } from "../utils/fileAccess";
import { getQuoteNextAction } from "../utils/quoteNextAction";
import { useSecureFileUrl } from "../hooks/useSecureFileUrl";
import DesignerAssetReviewDrawer from "../components/designer/DesignerAssetReviewDrawer";
import { isOrderOverdue } from "../utils/orderDeadline";
import { OPERATIONAL_ORDER_COLUMNS, QUOTE_ORDER_SELECT } from "../utils/orderListSelect";
import { getProductionFiles } from "../utils/production";
import { countDesignerGridColumns, getOrderCardPage } from "../utils/designerCardPagination";
import { useAuth } from "../hooks/useAuth";
import { showCreditActionFeedback } from "../utils/notifications";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import NotificationCenter from "../components/NotificationCenter";
import "../css-components/page-seller.css";
import "../css-components/page-admin.css";
import "../components/clients/AdminClientsModule.css";
import OrderReviewCard from "../components/orders/OrderReviewCard";
import OrderReviewBadge from "../components/orders/OrderReviewBadge";
import NewOrderBadge from "../components/orders/NewOrderBadge";
import ReturnToDesignerModal from "../components/orders/ReturnToDesignerModal";
import { getReturnTargetLabel } from "../components/orders/returnToDesignerPresentation";
import { OrderReturnHandoffPanel, ReturnedToCashierBadge } from "../components/orders/OrderReturnHandoff";
import { loadClients, orderMatchesClientFilter, searchClients, NO_CLIENT_FILTER_VALUE } from "../utils/clients";
import { compareCreditClientUrgency, formatCreditAge, getCreditAgeDays, getCreditAgingTone, getOldestOpenIssuedAt } from "../utils/creditAging";
import { applyOrdersSnapshot } from "../utils/orderRealtime";
import "../css-components/page-production.css";
import "../css-components/page-quote.css";
import ArchiveOrderModal from "../components/ui/ArchiveOrderModal";
import PaymentFormModal from "../components/ui/PaymentFormModal";
import {
  canArchiveOrder,
  archiveOrder,
} from "../utils/archive";
import {
  CreditPendingAlertModal,
  CreditCustomReminderDueModal,
  CreditReminderCreateModal,
} from "../components/ui/CreditReminderModals";
import { toUserMessage } from "../utils/userFacingError";
import { Modal } from "../components/orders/CreateOrderModal";
import { isOpenCreditReceivable, canSettleCredit, normalizeCreditRow, reconcileCreditSettlement, loadQuoteCreditWorkspace } from "../utils/quoteCreditWorkspace";
// Normaliza texto a minúsculas y sin espacios para comparaciones seguras
const normalizeText = (value) => String(value || "").trim().toLowerCase();
const INVOICE_PAYMENT_FIELD = "invoice_payment";
const CANONICAL_PAYMENT_KEY_PATTERN = /^orders\/[0-9a-f-]{36}\/payment-\d+-[a-z0-9._-]+$/;
const CASHIER_PAYMENT_LABEL_OVERRIDES = {
  [PAYMENT_STATUS.PENDING]: "Pendiente",
  [PAYMENT_STATUS.PARTIAL]: "Parcial",
};
const getCanonicalPaymentReceiptCandidate = (order) => {
  const reference = String(order?.invoice_payment || "").trim();
  const scheme = reference.startsWith("supabase://")
    ? "supabase://"
    : reference.startsWith("r2://")
      ? "r2://"
      : "";
  if (!scheme || reference.includes("?") || reference.includes("#")) return "";

  const path = reference.slice(scheme.length);
  const separator = path.indexOf("/");
  const bucket = separator > 0 ? path.slice(0, separator) : "";
  const key = separator > 0 ? path.slice(separator + 1) : "";
  const isSupabasePaymentBucket = scheme === "supabase://" && bucket === "payment-invoice";
  const isR2Bucket = scheme === "r2://" && /^[a-z0-9][a-z0-9.-]*$/.test(bucket);

  return (isSupabasePaymentBucket || isR2Bucket)
    && order?.id
    && CANONICAL_PAYMENT_KEY_PATTERN.test(key)
    && key.startsWith(`orders/${order.id}/`)
    ? reference
    : "";
};
const hasVerifiedPaymentReceipt = (order) => {
  const reference = getCanonicalPaymentReceiptCandidate(order);
  if (!reference) return false;

  return Array.isArray(order?.order_files) && order.order_files.some((file) => (
    file?.provider
    && file?.bucket
    && file?.object_key
    && `${file.provider}://${file.bucket}/${file.object_key}` === reference
    && file.category === "payment"
    && file.status === "uploaded"
    && !file.deleted_at
    && Boolean(file.payment_image_verified_at)
    && /^image\/[a-z0-9][a-z0-9.+-]*$/i.test(String(file.content_type || ""))
  ));
};
const PER_PAGE = 15;
// Verifica si una orden está asignada a un usuario específico de cotización
const hasQuoteAssignment = (order, quoteUserId) => QUOTE_ASSIGNMENT_FIELDS.some(field => order?.[field] === quoteUserId);
// Obtiene el ID del vendedor que creó la orden
const resolveSellerId = (order) => order?.seller_id || order?.created_by || null;
// Obtiene el nombre del vendedor buscando en el directorio o usando valor por defecto
const resolveSellerName = (order, sellerDirectory) => order?.seller_name || sellerDirectory?.[resolveSellerId(order)] || "No definido";
// Verifica si una orden puede ser editada en cotización (debe estar en estado IN_QUOTE, no pagada, no archivada)
const isQuoteEditable = (order) => (
  !order?.is_archived_quote &&
  !order?.production_authorized_at &&
  !order?.production_authorized_by &&
  !isPaymentPaid(order?.payment_status) &&
  !isPaymentCredit(order?.payment_status) &&
  (isOrderStatus(order?.status, ORDER_STATUS.IN_QUOTE) || isPaymentPartial(order?.payment_status))
);
// Verifica si una orden está asignada al usuario actual
const isOrderAssignedToQuote = (order, quoteUserId) => Boolean(order?.id) && hasQuoteAssignment(order, quoteUserId);
const canCorrectPaidPayment = (order, userId, actorProfile) => (
  actorProfile?.role === "quote"
  && actorProfile?.employment_status !== false
  && !actorProfile?.deleted_at
  && isOrderAssignedToQuote(order, userId)
  && isOrderStatus(order?.status, ORDER_STATUS.IN_QUOTE)
  && isPaymentPaid(order?.payment_status)
  && !order?.production_authorized_at
  && !order?.production_authorized_by
  && !order?.is_archived
  && !order?.is_archived_admin
  && !order?.is_archived_designer
  && !order?.is_archived_quote
  && !order?.is_archived_production
  && !order?.is_archived_delivery
  && order?.operational_status !== "blocked"
);
const canResolveProductionPartialPayment = (order, userId, actorProfile) => (
  actorProfile?.role === "quote"
  && actorProfile?.employment_status !== false
  && !actorProfile?.deleted_at
  && isOrderAssignedToQuote(order, userId)
  && isPaymentPartial(order?.payment_status)
  && [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION, ORDER_STATUS.IN_COMPLETED].includes(order?.status)
  && Boolean(order?.production_authorized_at && order?.production_authorized_by)
  && !order?.is_archived
  && !order?.is_archived_admin
  && !order?.is_archived_designer
  && !order?.is_archived_quote
  && !order?.is_archived_production
  && !order?.is_archived_delivery
  && order?.operational_status !== "blocked"
);
// Verifica si una orden puede ser archivada (recibe userId explícitamente)
const canArchiveQuoteOrder = (order, userId) => canArchiveOrder(order, ARCHIVE_MODULES.QUOTE, userId);
// Verifica si una orden fue devuelta (tiene estado de diseño/pendiente Y razón de devolución)
const isReturnedOrder = (order) => isOrderStatusIn(order?.status, [ORDER_STATUS.IN_DESIGN, ORDER_STATUS.PENDING]) && Boolean(String(order?.return_reason || "").trim());
const getInitials = (name) => String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const formatCreditDate = (value) => (value ? formatDate(value) : "---");
const CREDIT_REMINDER_FALLBACK_CHECK_MS = 30000;
const CREDIT_REMINDER_SERVER_TIME_RESYNC_MS = 300000;
const CREDIT_REMINDER_MAX_TIMEOUT_MS = 2147483000;
const CREDIT_REMINDER_TIME_ZONE = "America/Santo_Domingo";
const formatCreditReminderDate = (value) => {
  if (!value || !Number.isFinite(new Date(value).getTime())) return "---";
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "short", timeStyle: "short", timeZone: CREDIT_REMINDER_TIME_ZONE }).format(new Date(value));
};
const getMonotonicNow = () => (
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : 0
);
const getCreditReminderServerNow = (clock) => {
  if (!clock) return null;
  return clock.serverNowMs + (getMonotonicNow() - clock.clientMonotonicMs);
};
const getTimeZoneDateParts = (date, timeZone = CREDIT_REMINDER_TIME_ZONE) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  return Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
};
const formatDatetimeLocalParts = ({ year, month, day, hour = 0, minute = 0 }) => (
  `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
);
const getTimeZoneOffsetMs = (date, timeZone = CREDIT_REMINDER_TIME_ZONE) => {
  const parts = getTimeZoneDateParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second || 0);
  return asUtc - date.getTime();
};
const parseDatetimeLocalValue = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || "");
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  return {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
  };
};
const zonedDatetimeLocalToUtcMs = (value, timeZone = CREDIT_REMINDER_TIME_ZONE) => {
  const parts = parseDatetimeLocalValue(value);
  if (!parts) return NaN;

  const utcGuess = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
  const firstOffset = getTimeZoneOffsetMs(new Date(utcGuess), timeZone);
  const firstInstant = utcGuess - firstOffset;
  const secondOffset = getTimeZoneOffsetMs(new Date(firstInstant), timeZone);
  return utcGuess - secondOffset;
};
const getDefaultCreditReminderAt = (baseTimeMs) => {
  const baseDate = Number.isFinite(baseTimeMs) ? new Date(baseTimeMs) : new Date();
  const countryParts = getTimeZoneDateParts(baseDate, CREDIT_REMINDER_TIME_ZONE);
  const nextDay = new Date(Date.UTC(countryParts.year, countryParts.month - 1, countryParts.day + 1, 9, 0, 0));
  return formatDatetimeLocalParts({
    year: nextDay.getUTCFullYear(),
    month: nextDay.getUTCMonth() + 1,
    day: nextDay.getUTCDate(),
    hour: 9,
    minute: 0,
  });
};
const getMinimumCreditReminderAt = (baseTimeMs) => {
  if (!Number.isFinite(baseTimeMs)) return "";
  const countryParts = getTimeZoneDateParts(new Date(baseTimeMs), CREDIT_REMINDER_TIME_ZONE);
  return formatDatetimeLocalParts({
    year: countryParts.year,
    month: countryParts.month,
    day: countryParts.day,
    hour: countryParts.hour,
    minute: countryParts.minute,
  });
};
const getCreditReceivableStatusLabel = (status) => {
  const labels = {
    open: "Pendiente",
    resolved: "Resuelta",
    void: "Anulada",
  };
  return labels[status] || status || "Pendiente";
};
const getCreditReceivableStatusStyle = (status) => {
  if (status === "resolved") return { background: "#DCFCE7", color: "#166534", border: "1px solid #22C55E40" };
  if (status === "void") return { background: "#F1F5F9", color: "#475569", border: "1px solid #CBD5E140" };
  return { background: "#FEF3C7", color: "#92400E", border: "1px solid #F59E0B40" };
};
// Badge que indica que una orden fue devuelta para correcciones

// Badge que indica que una orden fue devuelta para correcciones
function ReturnedBadge({ compact = false }) {
  return (
    <span className={`ps-returned-badge${compact ? " compact" : ""}`}>
      Devuelta
    </span>
  );
}

const QuoteOrderInfoPanel = memo(function QuoteOrderInfoPanel({ order, sellerName }) {
  return (
    <div className="pq-panel pq-info-panel">
      <div className="pq-panel-title pq-panel-title--accent"><Icons.Clipboard /> Información de la orden</div>
      <div className="pq-info-list">
        <div className="pq-info-row">
          <span className="pq-info-icon"><Icons.User /></span>
          <div className="pq-info-content">
            <span className="pq-info-label">Cliente</span>
            <strong className="pq-info-value">{order.client_name || "No definido"}</strong>
          </div>
        </div>
        <div className="pq-info-row">
          <span className="pq-info-icon"><Icons.User /></span>
          <div className="pq-info-content">
            <span className="pq-info-label">{getOrderOriginLabel(order)}</span>
            <strong className="pq-info-value">{sellerName}</strong>
          </div>
        </div>
        <div className="pq-info-row">
          <span className="pq-info-icon"><Icons.Phone /></span>
          <div className="pq-info-content">
            <span className="pq-info-label">Teléfono</span>
            <strong className="pq-info-value">{order.client_contact || order.client_phone || "No definido"}</strong>
          </div>
        </div>
        <div className="pq-info-row">
          <span className="pq-info-icon"><Icons.Clipboard /></span>
          <div className="pq-info-content">
            <span className="pq-info-label">Tipo</span>
            <strong className="pq-info-value">{order.order_type === "orden 911" ? "911" : "Normal"}</strong>
          </div>
        </div>
        {/* Day 6: Caja charges for the job, so it sees what the job is and when it is due. */}
        <div className="pq-info-row">
          <span className="pq-info-icon"><Icons.Calendar /></span>
          <div className="pq-info-content">
            <span className="pq-info-label">Fecha de entrega</span>
            <strong className={`pq-info-value${isOrderOverdue(order) ? " pq-info-value--overdue" : ""}`}>
              {order.delivery_date ? formatDate(order.delivery_date) : "Por definir"}
            </strong>
          </div>
        </div>
        <div className="pq-info-row pq-info-row--wide">
          <span className="pq-info-icon"><Icons.FileText /></span>
          <div className="pq-info-content">
            <span className="pq-info-label">Descripción del trabajo</span>
            <strong className="pq-info-value pq-info-value--text">{order.description?.trim() || "Sin descripción del trabajo"}</strong>
          </div>
        </div>
      </div>
    </div>
  );
});

// Voucher content for ONE file variant. The parent remounts it (key) when it falls back from the light "preview"
// variant to the original, so the hook state always belongs to the variant being shown (no stale errors).
function QuoteOrderVoucherContent({ previewReference, variant, onUseOriginal }) {
  const usesGateway = requiresOrderAssetGateway(previewReference);
  const [imageStatus, setImageStatus] = useState("loading");
  const [dimensions, setDimensions] = useState(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  // Same loading path as the Designer voucher: shared signed-URL cache and the 1600px WebP variant first.
  const secure = useSecureFileUrl(usesGateway ? previewReference : null, { download: false, variant });
  const resolveFailed = usesGateway && Boolean(secure.error);

  useEffect(() => {
    if (resolveFailed && variant === "preview") onUseOriginal();
  }, [onUseOriginal, resolveFailed, variant]);

  const previewUrl = usesGateway ? secure.resolvedUrl : previewReference;
  const failed = imageStatus === "error" || (resolveFailed && variant === "original");
  const ready = imageStatus === "ready";

  if (failed) return <span className="pq-preview-empty" role="alert">No se pudo cargar el voucher de la orden.</span>;

  return (
    <>
      {/* The skeleton is absolutely positioned (see .pq-voucher-image-frame): it needs its own
          relative frame, otherwise it anchors to the drawer and covers the whole panel. */}
      <div className={`pq-work-preview pq-voucher-image-frame${ready ? " is-ready" : ""}`}>
        {previewUrl && (
          <img
            src={previewUrl}
            alt="Voucher de la orden"
            className={`pq-work-preview-image${ready ? "" : " is-loading"}`}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth && naturalHeight) setDimensions({ width: naturalWidth, height: naturalHeight });
              setImageStatus("ready");
            }}
            onError={() => {
              if (usesGateway && variant === "preview") {
                onUseOriginal();
                return;
              }
              setImageStatus("error");
            }}
          />
        )}
        {ready
          ? <button type="button" className="pq-voucher-open" aria-label="Ver voucher en grande" onClick={() => setViewerOpen(true)} />
          : <div className="pq-voucher-skeleton" role="status" aria-label="Cargando voucher de la orden..."><span /></div>}
      </div>
      {ready && <div className="pq-work-preview-actions">
        <button type="button" className="pq-work-preview-btn" onClick={() => setViewerOpen(true)}>
          <Icons.Eye /> Ver completo
        </button>
      </div>}
      {viewerOpen && previewUrl && (
        // The same viewer the Designer uses, centered. It reuses the URL already loaded above (no second request).
        <DesignerAssetReviewDrawer
          key={previewReference}
          asset={{ url: previewReference, name: "Voucher de la orden", type: "image", variant, centered: true, resolvedUrl: previewUrl, ...dimensions }}
          centered
          onClose={() => setViewerOpen(false)}
        />
      )}
    </>
  );
}

function QuoteOrderVoucherPreview({ order }) {
  const previewReference = String(order?.preview_image || "").trim();
  // Remember which file fell back to the original, so a different order starts again with the light variant.
  const [fallback, setFallback] = useState({ reference: "", original: false });
  const variant = fallback.original && fallback.reference === previewReference ? "original" : "preview";
  const useOriginal = useCallback(() => setFallback({ reference: previewReference, original: true }), [previewReference]);

  return (
    <section className="pq-detail-preview-card" aria-label="Voucher de la orden">
      <span className="pq-description-label pq-description-label--soft pq-detail-card-title">
        <Icons.Eye /> Voucher de la orden
      </span>
      {previewReference
        ? <QuoteOrderVoucherContent key={`${previewReference}:${variant}`} previewReference={previewReference} variant={variant} onUseOriginal={useOriginal} />
        : <span className="pq-preview-empty">No hay voucher de la orden cargado.</span>}
    </section>
  );
}

// MODAL PARA DEVOLVER ÓRDENES AL DISEÑADOR
// Cuando hay problemas con el diseño, la orden se devuelve al diseñador o vendedor
// Se debe especificar el motivo de la devolución para que sepan qué corregir
// Este modal determina automáticamente si la devuelve al diseñador o vendedor
// basándose en el tipo de diseño (interno vs. externo)

// MODAL PRINCIPAL DE DETALLE DE COTIZACIÓN
// Este es el modal más importante de la página
// Permite:
// 1. Ver todos los detalles de la orden (cliente, vendedor, materiales, descripción, archivos)
// 2. Confirmar o rechazar pagos
// 3. Subir comprobantes de pago (solo si el estado es "Pagado")
// 4. Devolver la orden al diseñador si hay problemas
// 5. Archivar órdenes completadas


export function QuoteOrderDetailModal({
  open,
  onClose,
  order,
  onOpenPayment,
  canCorrectPayment = false,
  canResolveProductionPartialPaymentEligible = false,
  remoteOrderMissing = false,
  onAuthorizeProduction,
  authorizingProduction,
  sellerDirectory,
  onOpenReturnModal,
  pendingReview,
  onAcknowledgeReview,
  reviewAcknowledging,
  reviewError,
  returnAcknowledgement,
  returnHistory,
  onAcknowledgeReturn,
  returnAcknowledging,
}) {
  const [drawerClosing, setDrawerClosing] = useState(false);
  const drawerCloseTimeoutRef = useRef(null);
  const focusRestoreTimeoutRef = useRef(null);
  const drawerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const drawerIsOpen = Boolean(open && order);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    setDrawerClosing(false);
    window.clearTimeout(drawerCloseTimeoutRef.current);
  }, [open, order?.id]);

  useEffect(() => () => window.clearTimeout(drawerCloseTimeoutRef.current), []);

  useLayoutEffect(() => {
    if (!drawerIsOpen) return undefined;
    window.clearTimeout(focusRestoreTimeoutRef.current);

    const previouslyFocusedElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const background = drawerRef.current?.closest(".pq-root")?.querySelector(":scope > .pq-main");
    const wasInert = Boolean(background?.inert);
    const previousAriaHidden = background?.getAttribute("aria-hidden");

    if (background) {
      background.inert = true;
      background.setAttribute("aria-hidden", "true");
    }
    drawerRef.current?.focus();

    return () => {
      if (background) {
        background.inert = wasInert;
        if (previousAriaHidden === null) background.removeAttribute("aria-hidden");
        else background.setAttribute("aria-hidden", previousAriaHidden);
      }
      if (previouslyFocusedElement?.isConnected) {
        focusRestoreTimeoutRef.current = window.setTimeout(() => {
          if (previouslyFocusedElement.isConnected) previouslyFocusedElement.focus();
        }, 0);
      }
    };
  }, [drawerIsOpen]);

  const handleClose = useCallback(() => {
    if (drawerClosing) return;
    setDrawerClosing(true);
    const closeDelay = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? 0 : 220;
    drawerCloseTimeoutRef.current = window.setTimeout(() => onCloseRef.current?.(), closeDelay);
  }, [drawerClosing]);

  const handleDrawerKeyDown = useCallback((event) => {
    if (!drawerRef.current?.contains(event.target)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      handleClose();
      return;
    }

    if (event.key !== "Tab") return;

    const focusableElements = Array.from(drawerRef.current?.querySelectorAll(
      'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ) || []).filter(element => !element.hasAttribute("hidden") && element.getAttribute("aria-hidden") !== "true");
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    const activeElement = document.activeElement;

    if (!firstElement) {
      event.preventDefault();
      drawerRef.current?.focus();
    } else if (event.shiftKey && (activeElement === firstElement || activeElement === drawerRef.current)) {
      event.preventDefault();
      lastElement.focus();
    } else if (!event.shiftKey && activeElement === lastElement) {
      event.preventDefault();
      firstElement.focus();
    }
  }, [handleClose]);

  if (!open || !order) return null;

  const productionFiles = getProductionFiles(order);
  const assetRole = order.order_design_type === "EXTERNAL_DESING" ? "client_source" : "internal_deliverable";
  const authorizationFiles = productionFiles.filter((file) => file.design_asset_role === assetRole);
  const productionFilesReadyForAuthorization = authorizationFiles.length > 0 && authorizationFiles.every((file) => (
    Boolean(file?.production_area_code)
  ));
  const productionFilesAuthorizationBlocker = authorizationFiles.length === 0
    ? "Agrega al menos un archivo de producción para continuar."
    : "Completa el área de producción de cada archivo para continuar.";
  const createdAt = new Date(order.created_at).toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" });
  const canManagePayment = !remoteOrderMissing && (isQuoteEditable(order) || canCorrectPayment || canResolveProductionPartialPaymentEligible);
  const canReturnToDesigner = !remoteOrderMissing && isOrderStatus(order?.status, ORDER_STATUS.IN_QUOTE) && !isPaymentPaid(order?.payment_status) && !order?.is_archived_quote;
  const isAuthorizationContextVisible = Boolean(onAuthorizeProduction)
    && !remoteOrderMissing
    && isOrderStatus(order?.status, ORDER_STATUS.IN_QUOTE)
    && !order?.production_authorized_at
    && !order?.is_archived
    && !order?.is_archived_admin
    && !order?.is_archived_designer
    && !order?.is_archived_quote
    && !order?.is_archived_production
    && !order?.is_archived_delivery
    && order?.operational_status !== "blocked";
  const isPaymentEligibleForAuthorization = isPaymentProductionEligible(order?.payment_status);
  const canAuthorizeProductionBase = isAuthorizationContextVisible && isPaymentEligibleForAuthorization;
  const canAuthorizeProduction = canAuthorizeProductionBase && productionFilesReadyForAuthorization;
  const showIncompleteProductionFilesBlocker = canAuthorizeProductionBase && !productionFilesReadyForAuthorization;
  const showPaymentAuthorizationBlocker = isAuthorizationContextVisible
    && productionFilesReadyForAuthorization
    && !isPaymentEligibleForAuthorization;
  const returnedReason = String(order?.return_reason || "").trim();
  const paymentStatus = normalizePaymentStatus(order.payment_status);
  const invoiceNumber = String(order.invoice_number || "").trim();
  const nextAction = getQuoteNextAction({
    isArchived: Boolean(order.is_archived || order.is_archived_admin || order.is_archived_designer
      || order.is_archived_quote || order.is_archived_production || order.is_archived_delivery),
    isBlocked: order.operational_status === "blocked",
    status: order.status,
    paymentStatus: order.payment_status,
    isAuthorized: Boolean(order.production_authorized_at),
    authorizationContext: isAuthorizationContextVisible,
    paymentEligible: isPaymentEligibleForAuthorization,
    showIncompleteFilesBlocker: showIncompleteProductionFilesBlocker,
    filesBlocker: productionFilesAuthorizationBlocker,
    canAuthorize: canAuthorizeProduction,
    authorizing: Boolean(authorizingProduction),
    canManagePayment,
  });
  // A CTA is only rendered when its handler exists, so the banner never offers what the footer cannot do.
  const nextActionHandlers = {
    "manage-payment": onOpenPayment ? () => onOpenPayment(order) : null,
    "authorize-production": onAuthorizeProduction ? () => onAuthorizeProduction(order) : null,
  };
  const nextActionHandler = nextAction?.cta ? nextActionHandlers[nextAction.cta.target] : null;

  return (
    <div
      className={`pq-overlay pq-order-detail-drawer-overlay${drawerClosing ? " is-closing" : ""}`}
      onClick={event => event.target === event.currentTarget && handleClose()}
    >
      <div
        ref={drawerRef}
        className={`pq-modal pq-order-detail-drawer${drawerClosing ? " is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pq-order-detail-title"
        tabIndex={-1}
        onKeyDown={handleDrawerKeyDown}
      >
        <div className="pq-modal-header">
          <div className="pq-order-detail-header-content">
            <div className="pq-order-detail-heading">
              <span className="pq-modal-kicker">Detalle de caja</span>
              <h2 className="pq-modal-title" id="pq-order-detail-title">Orden #{order.id?.slice(0, 8).toUpperCase()}</h2>
            </div>
            <div className="pq-order-detail-header-summary" aria-label="Resumen de la orden">
              <StatusBadge status={order.status} className="pq-badge" order={order} />
              {Object.hasOwn(PAYMENT_COLORS, paymentStatus)
                ? <PaymentBadge status={order.payment_status} labelOverride={getPaymentStatusLabel(order.payment_status)} className="pq-badge" />
                : <span className="pq-badge pq-payment-status-unknown">{getPaymentStatusLabel(order.payment_status)}</span>}
              {isReturnedOrder(order) && <ReturnedBadge />}
              <span className="pq-flow-date"><Icons.Clock /> {createdAt}</span>
              <span className={`pq-order-detail-invoice-code${invoiceNumber ? "" : " pq-order-detail-invoice-code--empty"}`}>
                <Icons.FileText /> {invoiceNumber || "Sin registrar"}
              </span>
            </div>
          </div>
          <button className="ps-modal-close pq-order-detail-close" onClick={handleClose} aria-label="Cerrar detalle">
            <Icons.Close />
          </button>
        </div>

        <div className="pq-modal-body">
          {remoteOrderMissing && <div className="pq-next-action is-warning" role="alert">Esta orden ya no está disponible en tu bandeja de Caja.</div>}
          {!remoteOrderMissing && nextAction && (
            <section
              className={`pq-next-action is-${nextAction.tone}`}
              role={nextAction.tone === "danger" ? "alert" : "status"}
              aria-label="Siguiente acción de la orden"
              data-next-action={nextAction.id}
            >
              <div className="pq-next-action__copy">
                <strong>{nextAction.title}</strong>
                <span>{nextAction.detail}</span>
              </div>
              {nextAction.cta && nextActionHandler && (
                <button type="button" className="pq-next-action__cta" onClick={nextActionHandler} disabled={Boolean(nextAction.cta.disabled)}>
                  {nextAction.cta.label}
                </button>
              )}
            </section>
          )}
          {!remoteOrderMissing && <OrderReturnHandoffPanel
            acknowledgementHandoff={returnAcknowledgement}
            history={returnHistory}
            onAcknowledge={onAcknowledgeReturn}
            acknowledging={returnAcknowledging}
          />}
          {!remoteOrderMissing && <OrderReviewCard
            pendingReview={pendingReview}
            onAcknowledge={onAcknowledgeReview}
            acknowledging={reviewAcknowledging}
            error={reviewError}
          />}

          <div className="pq-detail-grid">
            <QuoteOrderInfoPanel order={order} sellerName={resolveSellerName(order, sellerDirectory)} />

            <div className="pq-detail-visual-column">
              <QuoteOrderVoucherPreview order={order} />
            </div>
          </div>

          {isReturnedOrder(order) && (
            <div className="pq-panel pq-return-panel">
              <div className="pq-panel-title">Motivo de devolución</div>
              <div className="pq-return-reason">{returnedReason}</div>
            </div>
          )}

          </div>
          <div className="pq-modal-actions pq-modal-footer">
            {/* Footer modal quote */}
            <div className="pq-modal-primary-actions" role="group" aria-label="Acciones principales de la orden">
              {/* // Boton para gestionar el estado de pago de la orden  */}
              <button
                type="button"
                className="pq-btn pq-btn-primary pq-manage-payment-btn"
                onClick={() => onOpenPayment?.(order)}
                disabled={!canManagePayment}
              >
                <Icons.Receipt /> Gestionar pagos
              </button>
              {/* // Boton para ocultar el modal de detalles de la orden */}
              {canReturnToDesigner && (
                <button type="button" className="pq-btn pq-btn-return" onClick={() => onOpenReturnModal?.(order)}>
                  <Icons.ArrowLeft />
                  {`Devolver al ${getReturnTargetLabel(order)}`}
                </button>
              )}
              {canAuthorizeProduction && (
                <div className="pq-payment-actions">
                  <button type="button" className="pq-btn pq-btn-primary pq-manage-payment-btn" onClick={() => onAuthorizeProduction?.(order)} disabled={authorizingProduction}>
                    <Icons.Check /> {authorizingProduction ? "Autorizando..." : "Autorizar para Producción"}
                  </button>
                </div>
              )}
              {showIncompleteProductionFilesBlocker && (
                <div className="pq-payment-authorization-blocker" role="status" tabIndex={0} aria-describedby={`pq-production-authorization-tooltip-${order.id}`}>
                  <button type="button" className="pq-btn pq-btn-primary pq-manage-payment-btn" disabled>
                    <Icons.Check /> Autorizar para Producción
                  </button>
                  <span className="pq-production-authorization-tooltip" id={`pq-production-authorization-tooltip-${order.id}`} role="tooltip">{productionFilesAuthorizationBlocker}</span>
                </div>
              )}
              {showPaymentAuthorizationBlocker && (
                <div className="pq-payment-authorization-blocker" role="status" tabIndex={0} aria-describedby={`pq-production-authorization-tooltip-${order.id}`}>
                  <button type="button" className="pq-btn pq-btn-primary pq-manage-payment-btn" disabled>
                    <Icons.Check /> Autorizar para Producción
                  </button>
                  <span className="pq-production-authorization-tooltip" id={`pq-production-authorization-tooltip-${order.id}`} role="tooltip">Para autorizar la producción, el pago debe estar Pagado, Parcial o Crédito.</span>
                </div>
              )}
            </div>
            <button className="pq-btn pq-btn-secondary" onClick={onClose}>Cerrar</button>
          </div>
        </div>
      </div>
  );
}

function RegisteredClientLinkModal({
  open,
  order,
  clients,
  clientsLoading,
  selectedClient,
  onSelectClient,
  onSearchClient,
  onClose,
  onConfirm,
  loading,
}) {
  if (!open || !order) return null;

  return (
    <div className="pq-overlay" onClick={event => event.target === event.currentTarget && !loading && onClose()}>
      <div className="pq-modal pq-modal-compact">
        <div className="pq-modal-header">
          <div>
            <span className="pq-modal-kicker">Orden heredada</span>
            <h2 className="pq-modal-title">Vincular cliente registrado</h2>
          </div>
          <button className="pq-icon-btn" onClick={onClose} aria-label="Cerrar vinculacion" disabled={loading}>
            <Icons.X />
          </button>
        </div>

        <div className="pq-modal-body">
          <div className="pq-inline-error">
            Esta orden no tiene un cliente registrado. Selecciona un cliente existente para continuar con credito y otros flujos criticos.
          </div>

          <div className="pq-info-list">
            <div className="pq-info-row"><span>Dato heredado</span><strong>{order.client_name || "Sin nombre"}</strong></div>
            <div className="pq-info-row"><span>Telefono heredado</span><strong>{order.client_contact || order.client_phone || "No definido"}</strong></div>
          </div>

          <div className="pq-payment-field">
            <label>Cliente registrado</label>
            <ClientSelect
              clients={clients}
              value={selectedClient?.id || null}
              onSelect={onSelectClient}
              onSearch={onSearchClient}
              loading={clientsLoading}
              placeholder="Seleccionar cliente registrado"
              emptyText="No hay clientes registrados con esa busqueda."
            />
          </div>
        </div>

        <div className="pq-dialog-actions">
          <button className="pq-btn pq-btn-secondary" onClick={onClose} disabled={loading}>Cancelar</button>
          <button className="pq-btn pq-btn-primary" onClick={onConfirm} disabled={loading || !selectedClient?.id}>
            {loading ? "Vinculando..." : "Vincular cliente"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Plan 20261221-caja-credit-usability: the list shows clients, so its tabs count clients.
const CREDIT_CLIENT_TABS = [
  { value: "open", label: "Por cobrar", icon: <Icons.Clock aria-hidden="true" /> },
  { value: "due", label: "Recordatorio vencido", icon: <Icons.Bell aria-hidden="true" /> },
  { value: "clear", label: "Al día", icon: <Icons.Check aria-hidden="true" /> },
  { value: "all", label: "Todos", icon: <Icons.Clipboard aria-hidden="true" /> },
];

// Inside a client's panel the tabs count invoices.
const CREDIT_INVOICE_TABS = [
  { value: "open", label: "Por cobrar", icon: <Icons.Clock aria-hidden="true" /> },
  { value: "history", label: "Historial", icon: <Icons.Receipt aria-hidden="true" /> },
  { value: "all", label: "Todas", icon: <Icons.Clipboard aria-hidden="true" /> },
];

function CreditStatusTabs({ value, onChange, counts, tabs = CREDIT_CLIENT_TABS, label = "Estado de crédito" }) {
  return <div className="pq-order-filter-groups pp-workbench-tabs pq-credit-status-tabs" role="group" aria-label={label}>
    {tabs.map(({ value: status, label: tabLabel, icon }) => (
      <button key={status} type="button" className={value === status ? "active" : ""} aria-pressed={value === status} onClick={() => onChange(status)}>
        {icon}<span>{tabLabel}</span>{counts && <strong>{counts[status]}</strong>}
      </button>
    ))}
  </div>;
}

function CreditViewToggle({ mode, onChange }) {
  // Same order as the Caja toggle: list, then cards.
  return <div className="pq-workbench-view-toggle" aria-label="Modo de vista de créditos">
    <button type="button" className={mode === "table" ? "active" : ""} title="Vista de tabla" aria-label="Vista de tabla" aria-pressed={mode === "table"} onClick={() => onChange("table")}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/></svg>
    </button>
    <button type="button" className={mode === "cards" ? "active" : ""} title="Vista de tarjetas" aria-label="Vista de tarjetas" aria-pressed={mode === "cards"} onClick={() => onChange("cards")}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
    </button>
  </div>;
}

// "hace 9 días", toned by age. The days are written out, so color is never the only signal.
function CreditAgingLine({ openCount, oldestOpenIssuedAt }) {
  if (!openCount) return <span className="pq-credit-aging-text is-clear">Al día</span>;
  const days = getCreditAgeDays(oldestOpenIssuedAt);
  return <span className={`pq-credit-aging-text is-${getCreditAgingTone(days)}`}><Icons.Clock aria-hidden="true" />{formatCreditAge(days)}</span>;
}

const getBlockedReasons = (openInvoices) => [...new Set(openInvoices.filter(item => !canSettleCredit(item))
  .map(item => item.settlement_block_reason || "Revisa la orden antes de saldar."))];

const CREDIT_AGE_BADGE_TONE = { neutral: "neutral", warn: "warning", danger: "danger" };

function CreditReminderBadge({ reminder }) {
  if (!reminder) return <span className="acm-badge neutral">Sin programar</span>;
  const due = reminder.status === "due";
  return <span className={`acm-badge ${due ? "warning" : "info"}`} title={formatCreditReminderDate(reminder.remind_at)}>{due ? "Vencido" : "Programado"}</span>;
}

// Plan 20261221-caja-credit-visual-parity: the credit card has the anatomy and size of the Caja order card.
function CreditClientResults({ groups, mode, reminders, ready, reminderError, onOpen, onCreateReminder, onSettle }) {
  const renderClient = (group) => {
    const clientId = group.client.id;
    const name = group.client.name || "Cliente sin nombre";
    const openInvoices = group.invoices.filter(isOpenCreditReceivable);
    const eligibleInvoices = openInvoices.filter(canSettleCredit);
    const reminder = reminders[clientId];
    const blockedCount = openInvoices.length - eligibleInvoices.length;
    const blockedReasons = getBlockedReasons(openInvoices);
    const ageDays = openInvoices.length ? getCreditAgeDays(group.oldestOpenIssuedAt) : null;
    const ageTone = getCreditAgingTone(ageDays);
    const openClientDetail = () => {
      onOpen(clientId);
    };
    const handleClientRowKeyDown = (event) => {
      if (event.target !== event.currentTarget) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openClientDetail();
    };
    const statusBadge = openInvoices.length
      ? <span className="acm-badge warning">{openInvoices.length} pendiente{openInvoices.length === 1 ? "" : "s"}</span>
      : <span className="acm-badge success">Al día</span>;
    const ageBadge = openInvoices.length > 0 && <span className={`acm-badge ${CREDIT_AGE_BADGE_TONE[ageTone]}`}>{formatCreditAge(ageDays).replace(/^h/, "H")}</span>;
    const blockedSummary = blockedCount > 0 && <div className="pq-credit-card-followup is-blocked"><Icons.AlertCircle aria-hidden="true" /><div>
      <strong>{blockedCount} factura{blockedCount === 1 ? " no se puede" : "s no se pueden"} saldar</strong>
      <span>{blockedReasons.join(" ")} Abre las facturas para revisar la orden.</span>
    </div></div>;
    const settle = (event) => { event.stopPropagation(); onSettle({ client: group.client, orderIds: eligibleInvoices.map(item => item.order_id), mode: "all" }); };
    const viewInvoices = (event) => { event.stopPropagation(); openClientDetail(); };
    const createReminder = (event) => { event.stopPropagation(); onCreateReminder(group.client, openInvoices); };
    const settleLabel = `Marcar ${eligibleInvoices.length} facturas elegibles de ${name} como saldadas`;
    const reminderLabel = `${reminder ? "Editar" : "Crear"} recordatorio para ${openInvoices.length} facturas pendientes de ${name}`;
    if (mode === "table") return <tr key={clientId} className="pq-credit-client-row" role="button" tabIndex={0} onClick={openClientDetail} onKeyDown={handleClientRowKeyDown} aria-label={`Abrir cliente ${name}`}>
      <td><strong>{name}</strong></td>
      <td>{statusBadge}</td>
      <td><CreditAgingLine openCount={openInvoices.length} oldestOpenIssuedAt={group.oldestOpenIssuedAt} /></td>
      <td><CreditReminderBadge reminder={reminder} />{blockedCount > 0 && <small className="pq-credit-block-reason">{blockedCount} no se puede{blockedCount === 1 ? "" : "n"} saldar</small>}</td>
      <td><div className="pq-credit-table-actions">
        {eligibleInvoices.length > 0 && <button type="button" className="pq-btn pq-credit-primary-action" disabled={!ready} aria-label={settleLabel} onClick={settle}><Icons.Check aria-hidden="true" />Saldar ({eligibleInvoices.length})</button>}
        <button type="button" className="table-action-btn view" aria-label={`Ver facturas de ${name}`} title="Ver facturas" onClick={viewInvoices}><Icons.Eye aria-hidden="true" /></button>
        {openInvoices.length > 0 && <button type="button" className="table-action-btn pq-credit-reminder-btn" disabled={!ready || Boolean(reminderError)} aria-label={reminderLabel} title={reminder ? "Editar recordatorio" : "Crear recordatorio"} onClick={createReminder}><Icons.Bell aria-hidden="true" /></button>}
      </div></td>
    </tr>;
    return <article key={clientId} className="ps-order-card pq-credit-client-card" onClick={(event) => {
      if (event.target.closest("button, a, input, select, textarea")) return;
      openClientDetail();
    }}>
      <div className="ps-order-card-header">
        <div className="ps-order-card-title-row">
          <div className="ps-order-card-header-item ps-order-card-client-item"><Icons.User className="ps-order-card-icon" aria-hidden="true" /><strong className="ps-order-card-client-name" title={name}>{name}</strong></div>
          <div className="ps-order-card-header-item ps-order-card-status-item">{statusBadge}</div>
        </div>
        <div className="ps-order-card-id-row">
          <div className="ps-order-card-id-main"><Icons.Hash className="ps-order-card-icon" aria-hidden="true" /><strong className="ps-order-card-id">{group.invoices.length} factura{group.invoices.length === 1 ? "" : "s"} a crédito</strong></div>
          <span className="ps-order-card-header-badges">{ageBadge}</span>
        </div>
      </div>
      <div className="ps-order-card-fields">
        <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Receipt className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">Por cobrar</span></span><span className="ps-order-card-value">{openInvoices.length ? `${openInvoices.length} factura${openInvoices.length === 1 ? "" : "s"}` : "Ninguna"}</span></div></div>
        <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Clock className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">Más antigua</span></span><span className="ps-order-card-value ps-order-card-date-value">{formatCreditDate(group.oldestOpenIssuedAt)}</span></div></div>
        <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Calendar className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">Más reciente</span></span><span className="ps-order-card-value ps-order-card-date-value">{formatCreditDate(group.newestIssuedAt)}</span></div></div>
        <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Bell className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">Seguimiento</span></span><CreditReminderBadge reminder={reminder} /></div></div>
      </div>
      {blockedSummary && <div className="pq-credit-card-notices">{blockedSummary}</div>}
      <div className="ps-order-card-actions pq-credit-card-footer">
        {eligibleInvoices.length > 0
          ? <button type="button" className="card-action-btn view-text pq-credit-settle-card-btn" disabled={!ready} aria-label={settleLabel} title="Saldar facturas" onClick={settle}>Saldar ({eligibleInvoices.length})<Icons.Check aria-hidden="true" /></button>
          : <button type="button" className="card-action-btn view-text" aria-label={`Ver facturas de ${name}`} title="Ver facturas" onClick={viewInvoices}>Ver facturas<Icons.Eye aria-hidden="true" /></button>}
        <div className="ps-order-card-action-buttons pq-credit-card-icons">
          {eligibleInvoices.length > 0 && <button type="button" className="card-action-btn view" aria-label={`Ver facturas de ${name}`} title="Ver facturas" onClick={viewInvoices}><Icons.Eye aria-hidden="true" /></button>}
          {openInvoices.length > 0 && <button type="button" className="card-action-btn pq-credit-reminder-btn" disabled={!ready || Boolean(reminderError)} aria-label={reminderLabel} title={reminder ? "Editar recordatorio" : "Crear recordatorio"} onClick={createReminder}><Icons.Bell aria-hidden="true" /></button>}
        </div>
      </div>
    </article>;
  };
  return mode === "cards" ? <div className="ps-cards-grid pq-credit-cards-grid">{groups.map(renderClient)}</div> : <div className="pq-credit-table-wrap"><table className="pq-credit-table"><thead><tr><th>Cliente</th><th>Por cobrar</th><th>Antigüedad</th><th>Seguimiento</th><th>Acciones</th></tr></thead><tbody>{groups.map(renderClient)}</tbody></table></div>;
}

function CreditClientDetailView({
  group,
  initialFilter = "open",
  selectedCreditOrderIds,
  onToggleSelection,
  onToggleAll,
  onSettle,
  onCreateReminder,
  onViewOrder,
  onBack,
  ready,
  error,
  onRetry,
  reminder,
  actorNames,
  onAcknowledgeReminder,
  reminderCompletingId,
  onClearSelection,
  reminderError,
  covered,
}) {
  const clientId = group.client?.id;
  const openInvoices = group.invoices.filter((item) => isOpenCreditReceivable(item));
  const eligibleInvoices = group.invoices.filter(canSettleCredit);
  const settledInvoicesCount = group.invoices.filter((item) => item.status === "resolved").length;
  const detailAgeDays = getCreditAgeDays(group.oldestOpenIssuedAt);
  const detailAgeTone = openInvoices.length ? getCreditAgingTone(detailAgeDays) : "clear";
  const selectedIds = selectedCreditOrderIds[clientId] || [];
  const [detailSearch, setDetailSearch] = useState("");
  const [detailFilter, setDetailFilter] = useState(initialFilter);
  const [detailPage, setDetailPage] = useState(1);

  const filteredInvoices = useMemo(() => {
    const q = normalizeText(detailSearch);
    return group.invoices.filter((item) => {
      if (detailFilter === "open" && !isOpenCreditReceivable(item)) return false;
      if (detailFilter === "history" && isOpenCreditReceivable(item)) return false;
      if (!q) return true;
      return normalizeText(`${item.invoiceNumber || ""} ${item.order_id || ""}`).includes(q);
    });
  }, [detailFilter, detailSearch, group.invoices]);

  const CREDIT_DETAIL_PAGE_SIZE = 7;
  const detailTotalPages = Math.max(1, Math.ceil(filteredInvoices.length / CREDIT_DETAIL_PAGE_SIZE));
  const safeDetailPage = Math.min(detailPage, detailTotalPages);
  const paginatedInvoices = filteredInvoices.slice((safeDetailPage - 1) * CREDIT_DETAIL_PAGE_SIZE, safeDetailPage * CREDIT_DETAIL_PAGE_SIZE);
  const eligiblePage = paginatedInvoices.filter(canSettleCredit);
  const allOpenSelected = eligiblePage.length > 0 && eligiblePage.every(item => selectedIds.includes(item.order_id));

  useEffect(() => {
    setDetailPage(1);
  }, [clientId, detailSearch, detailFilter]);

  const footer = (
    <div className="pq-credit-drawer-actions">
      <div className="pq-credit-selection-summary">
        <span className="pq-badge pq-credit-info-badge">{selectedIds.length} seleccionada{selectedIds.length === 1 ? "" : "s"}</span>
        {selectedIds.length > 0 && <button type="button" className="pq-btn pq-btn-secondary" onClick={() => onClearSelection(clientId)}>Limpiar</button>}
      </div>
      <div className="pq-credit-drawer-buttons">
        {/* One decision, one button: it settles the selection when there is one, otherwise every eligible invoice. */}
        {selectedIds.length > 0 ? (
          <button type="button" className="pq-btn pq-credit-settle-btn pq-credit-primary-action" disabled={!ready}
            onClick={() => onSettle({ client: group.client, orderIds: selectedIds, mode: "selected" })}>
            <Icons.Check aria-hidden="true" />Saldar {selectedIds.length} seleccionada{selectedIds.length === 1 ? "" : "s"}
          </button>
        ) : (
          <button type="button" className="pq-btn pq-credit-settle-btn pq-credit-primary-action" disabled={!ready || !eligibleInvoices.length}
            onClick={() => onSettle({ client: group.client, orderIds: eligibleInvoices.map(item => item.order_id), mode: "all" })}>
            <Icons.Check aria-hidden="true" />Saldar todas ({eligibleInvoices.length})
          </button>
        )}
      </div>
    </div>
  );

  return (
    <Modal open wide hideStripe onClose={() => { if (!covered) onBack(); }} closeOnEscape={!covered} closeOnBackdrop={!covered}
      overlayClassName="pq-credit-drawer-overlay" className="pq-credit-drawer" bodyClassName="pq-credit-drawer-body" footerClassName="pq-credit-drawer-footer"
      headerContent={<div className="pq-credit-drawer-title"><span className="pq-credit-drawer-avatar"><Icons.User aria-hidden="true" /></span><div><span className="pq-workbench-kicker">Órdenes a crédito</span><h2>{group.client?.name || "Cliente sin nombre"}</h2></div></div>}
      footer={footer} returnFocusFallback=".pq-credit-search-input">
      <section className="pq-credit-layout">
      <div className="pq-credit-detail-summary" aria-label="Resumen del cliente">
        <div className="pq-credit-detail-metric"><span className="pq-credit-detail-metric-icon is-pending"><Icons.Clock aria-hidden="true" /></span><div><strong>{group.pendingCount}</strong><span>Por cobrar</span></div></div>
        <div className="pq-credit-detail-metric"><span className="pq-credit-detail-metric-icon is-paid"><Icons.CheckCircle aria-hidden="true" /></span><div><strong>{settledInvoicesCount}</strong><span>Saldadas</span></div></div>
        <div className="pq-credit-detail-metric"><span className="pq-credit-detail-metric-icon"><Icons.Receipt aria-hidden="true" /></span><div><strong>{group.invoices.length}</strong><span>Total de facturas</span></div></div>
        <div className={`pq-credit-detail-metric pq-credit-detail-age is-${detailAgeTone}`}><span className="pq-credit-detail-metric-icon"><Icons.Calendar aria-hidden="true" /></span><div><strong>{openInvoices.length ? formatCreditAge(detailAgeDays).replace(/^h/, "H") : "Al día"}</strong><span>{openInvoices.length ? (openInvoices.length === 1 ? "Factura emitida" : "La más antigua") : "Sin facturas por cobrar"}</span></div></div>
      </div>
      {error && <div className="pq-credit-pending-banner" role="alert"><span>{error}</span><button className="pq-btn pq-btn-secondary" onClick={onRetry}>Reintentar</button></div>}
      {reminderError && <div className="pq-credit-pending-banner" role="alert"><span>{reminderError}</span><button className="pq-btn pq-btn-secondary" onClick={onRetry}>Reintentar</button></div>}
      {!ready && !error && <span role="status">Actualizando cartera…</span>}
      <div className={`pq-credit-reminder-card${reminder?.status === "due" ? " is-due" : ""}`}>
        <span className="pq-credit-reminder-icon"><Icons.Bell aria-hidden="true" /></span>
        <div className="pq-credit-reminder-copy">
          <div className="pq-credit-reminder-heading"><strong>Recordatorio de crédito</strong><span className={`pq-badge ${reminder?.status === "due" ? "pq-credit-reminder-due-badge" : reminder ? "pq-credit-info-badge" : "pq-credit-neutral-badge"}`}>{reminder ? (reminder.status === "due" ? "Vencido" : "Programado") : "Sin programar"}</span></div>
          {reminder ? <><span className="pq-credit-reminder-date"><Icons.Calendar aria-hidden="true" />{formatCreditReminderDate(reminder.remind_at)} · {actorNames[reminder.created_by] || reminder.created_by || "Caja"}</span><span className="pq-credit-reminder-note">{reminder.note}</span></> : <span>Programa el próximo seguimiento de este cliente.</span>}
        </div>
        <div className="pq-credit-reminder-actions">
          <button type="button" className={`pq-btn ${reminder ? "pq-credit-blue-btn" : "pq-credit-reminder-primary"}`} onClick={() => onCreateReminder(group.client, openInvoices)}
            disabled={!ready || Boolean(reminderError) || !openInvoices.length || Boolean(reminderCompletingId)}
            aria-label={`${reminder ? "Editar" : "Crear"} recordatorio para ${openInvoices.length} facturas pendientes`}>
            {reminder ? <Icons.Edit aria-hidden="true" /> : <Icons.Plus aria-hidden="true" />}{reminder ? "Editar" : "Crear recordatorio"}
          </button>
          {reminder && <button type="button" className="pq-btn pq-credit-reminder-primary" disabled={!ready || Boolean(reminderError) || Boolean(reminderCompletingId)} onClick={() => onAcknowledgeReminder(reminder)}><Icons.Check aria-hidden="true" />Marcar atendido</button>}
        </div>
      </div>
      <div className="pq-panel pq-credit-panel">
      <div className="pq-credit-invoice-panel-heading"><h3><Icons.Receipt aria-hidden="true" />Facturas del cliente</h3><span className="pq-badge pq-credit-info-badge">{filteredInvoices.length} {filteredInvoices.length === 1 ? "factura" : "facturas"}</span></div>
      <div className="pp-filters pq-credit-detail-filters">
        <label className="pp-filter-control pp-filter-search">
          <Icons.Search /><input type="search" value={detailSearch} onChange={event => setDetailSearch(event.target.value)} placeholder="Buscar por factura u orden..." aria-label="Buscar factura u orden" />
          {detailSearch && <button type="button" onClick={() => setDetailSearch("")} aria-label="Limpiar búsqueda"><Icons.X /></button>}
        </label>
        <CreditStatusTabs value={detailFilter} onChange={setDetailFilter} tabs={CREDIT_INVOICE_TABS} label="Facturas por estado" />
      </div>

        <div className="ps-table-wrap pa-credit-invoice-wrap">
          <table className="ps-table pq-credit-invoice-table" aria-label="Facturas del cliente">
            <colgroup>
              <col className="pq-credit-col-check" />
              <col className="pq-credit-col-invoice" />
              <col className="pq-credit-col-date" />
              <col className="pq-credit-col-state" />
              <col className="pq-credit-col-stage" />
              <col className="pq-credit-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th className="pa-credit-check-cell">
                  <input
                    type="checkbox"
                    checked={allOpenSelected}
                    disabled={!ready || eligiblePage.length === 0}
                    onChange={() => onToggleAll(clientId, eligiblePage)}
                    aria-label="Seleccionar facturas elegibles de esta página"
                  />
                </th>
                <th>Factura / orden</th>
                <th>Emisión</th>
                <th>Crédito</th>
                <th>Etapa</th>
                <th className="pa-credit-invoice-actions-col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.length === 0 ? (
                <tr>
                    <td colSpan={6} className="ps-table-empty">
                    <div className="acm-empty-state">
                      <Icons.Receipt />
                      <strong>No hay facturas</strong>
                      <span>{detailSearch ? "Intenta con otra búsqueda o límpiala." : detailFilter === "open" ? "Este cliente no tiene facturas por cobrar." : detailFilter === "history" ? "Todavía no hay facturas saldadas ni anuladas." : "No hay facturas registradas para este cliente."}</span>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedInvoices.map((item) => {
                  const itemOpen = isOpenCreditReceivable(item);
                  const selected = selectedIds.includes(item.order_id);
                  return (
                    <tr
                      key={item.id || item.order_id}
                      className="row-hover pq-credit-invoice-row"
                      onClick={() => onViewOrder(item)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (["Enter", " "].includes(event.key)) { event.preventDefault(); onViewOrder(item); }
                      }}
                      tabIndex={0}
                    >
                      <td className="td-pad pa-credit-check-cell">
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={!ready || !canSettleCredit(item)}
                          onChange={() => onToggleSelection(clientId, item.order_id)}
                          onClick={(event) => event.stopPropagation()}
                          aria-label={`Seleccionar factura ${item.invoiceNumber}`}
                        />
                      </td>
                      <td className="td-pad"><div className="pq-credit-invoice-identity"><strong>{item.invoiceNumber}</strong><span className="pq-credit-invoice-order-id">#{item.order_id?.slice(0, 8).toUpperCase() || "---"}</span></div></td>
                      <td className="td-pad pq-credit-invoice-date"><div className="pq-credit-invoice-date-stack"><span>{formatCreditDate(item.creditIssuedAt)}</span>{itemOpen && item.creditIssuedAt && <small>{formatCreditAge(getCreditAgeDays(item.creditIssuedAt))}</small>}</div></td>
                      <td className="td-pad pq-credit-invoice-state">
                        <span className="pq-badge" style={getCreditReceivableStatusStyle(item.status)}>
                          {getCreditReceivableStatusLabel(item.status)}
                        </span>
                        {itemOpen && !canSettleCredit(item) && <small className="pq-credit-block-reason">{item.settlement_block_reason || "No disponible para liquidar"}</small>}
                        {item.status === "resolved" && <small className="pq-credit-block-reason">{formatCreditDate(item.resolved_at)} · {item.order?.resolved_by_name || actorNames[item.resolved_by] || item.resolved_by || "Caja"}{item.resolution_note ? ` · ${item.resolution_note}` : ""}</small>}
                        {item.status === "void" && <small className="pq-credit-block-reason">{formatCreditDate(item.voided_at)} · {item.order?.voided_by_name || actorNames[item.voided_by] || item.voided_by || "Caja"}{item.void_reason ? ` · ${item.void_reason}` : ""}</small>}
                      </td>
                      <td className="td-pad">
                        <div className="pq-credit-invoice-stage">
                          {item.order?.status ? <StatusBadge status={item.order.status} className="pq-badge" bordered showDot={false} /> : <span className="pq-credit-block-reason">Sin contexto</span>}
                          {(item.order?.is_archived || item.order?.is_archived_quote || item.order?.is_archived_admin || item.order?.is_archived_designer || item.order?.is_archived_production || item.order?.is_archived_delivery) && <span className="pq-credit-invoice-archived">Archivada</span>}
                        </div>
                      </td>
                      <td className="td-pad td-actions">
                        <div className="table-actions pq-credit-invoice-actions">
                          {item.order && (
                            <button className="table-action-btn view" onClick={(event) => { event.stopPropagation(); onViewOrder(item); }} title="Ver orden" aria-label={`Ver orden de la factura ${item.invoiceNumber}`}>
                              <Icons.Eye />
                            </button>
                          )}
                          {canSettleCredit(item) && (
                            <button
                              className="pq-btn pq-credit-settle-btn"
                              disabled={!ready}
                              onClick={(event) => { event.stopPropagation(); onSettle({
                                client: group.client,
                                orderIds: [item.order_id],
                                invoices: [item.invoiceNumber],
                                mode: "single",
                              }); }}
                              title="Marcar factura saldada"
                              aria-label={`Marcar factura ${item.invoiceNumber} como saldada`}
                            >
                              Saldar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredInvoices.length > CREDIT_DETAIL_PAGE_SIZE && (
          <div className="acm-pagination-footer">
            <Pagination currentPage={safeDetailPage} totalPages={detailTotalPages} onPageChange={setDetailPage} />
          </div>
        )}

      </div>
      </section>
    </Modal>
  );
}

const mergeOrderWithProductionFiles = (baseOrder, nextOrder) => {
  const mergedOrder = {
    ...(baseOrder || {}),
    ...(nextOrder || {}),
  };

  if (!Array.isArray(mergedOrder.order_production_files) && Array.isArray(baseOrder?.order_production_files)) {
    mergedOrder.order_production_files = baseOrder.order_production_files;
  }

  return mergedOrder;
};

const isOrderStaleError = (error) => (
  error?.code === "ORDER_STALE" || String(error?.message || "").includes("ORDER_STALE")
);

function QuoteSkeletonLine({ className = "" }) {
  return <span className={`pq-skeleton-shape ${className}`} aria-hidden="true" />;
}

function QuoteOrderTableSkeleton({ rows, columns }) {
  return (
    <>
      <tr className="pq-sr-only"><td colSpan={columns}><span role="status" aria-live="polite">Cargando órdenes...</span></td></tr>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr className="pq-skeleton-row" aria-hidden="true" key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <td key={columnIndex}>
              {columnIndex === 0 ? (
                <div className="pq-skeleton-client"><QuoteSkeletonLine className="pq-skeleton-avatar" /><QuoteSkeletonLine className="pq-skeleton-line pq-skeleton-line--client" /></div>
              ) : columnIndex === columns - 1 ? (
                <QuoteSkeletonLine className="pq-skeleton-action" />
              ) : (
                <QuoteSkeletonLine className={`pq-skeleton-line pq-skeleton-line--cell-${columnIndex}`} />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function QuoteOrderCardsSkeleton() {
  return (
    <div className="ps-cards-grid pq-skeleton-region" aria-busy="true" aria-label="Cargando órdenes">
      <span className="pq-sr-only" role="status" aria-live="polite">Cargando órdenes...</span>
      {Array.from({ length: 10 }, (_, index) => (
        <article className="ps-order-card pq-order-card-skeleton" aria-hidden="true" key={index}>
          <div className="ps-order-card-client"><QuoteSkeletonLine className="pq-skeleton-avatar" /><div className="ps-order-card-client-main"><QuoteSkeletonLine className="pq-skeleton-line pq-skeleton-line--client" /><div className="ps-order-card-client-badges"><QuoteSkeletonLine className="pq-skeleton-pill" /></div></div></div>
          <div className="ps-order-card-fields">{[0, 1, 2, 3].map((field) => <div className="ps-order-card-field" key={field}><QuoteSkeletonLine className="pq-skeleton-line pq-skeleton-line--label" /><QuoteSkeletonLine className="pq-skeleton-line pq-skeleton-line--value" /></div>)}</div>
          <div className="ps-order-card-actions pq-order-card-skeleton-actions"><QuoteSkeletonLine className="pq-skeleton-action" /><QuoteSkeletonLine className="pq-skeleton-action" /><QuoteSkeletonLine className="pq-skeleton-action" /></div>
        </article>
      ))}
    </div>
  );
}

// F2-06: defined at module scope. Declared inside PageQuote it was a new component type on every render, so React
// destroyed and rebuilt the four metric cards on each keystroke anywhere on the page.
const CARD_ACCENTS = [
  { color: "#0284C7", bg: "#E0F2FE" },
  { color: "#F59E0B", bg: "#FEF3C7" },
  { color: "#10B981", bg: "#DCFCE7" },
  { color: "#8B5CF6", bg: "#EDE9FE" },
  { color: "#059669", bg: "#D1FAE5" },
];

function MetricCard({ icon, label, value, sub, subColor, accentIdx = 0 }) {
  const acc = CARD_ACCENTS[accentIdx];
  return (
    <div className="pd-metric-card pq-metric-card">
      <div className="pd-metric-glow" style={{ background: acc.bg }} />
      <div className="pd-metric-icon pq-metric-icon" style={{ background: acc.bg, color: acc.color }}>{icon}</div>
      <div className="pd-metric-copy">
        <div className="pd-metric-value pq-metric-value">{value}</div>
        <div className="pd-metric-label pq-metric-label">{label}</div>
        {sub && <div className="pd-metric-sub pq-metric-sub" style={{ color: subColor || acc.color }}>{sub}</div>}
      </div>
    </div>
  );
}

export default function PageQuote() {
  const navigate = useNavigate();
  const { user: authUser, profile: authProfile, signOut } = useAuth();

  // ============= ESTADOS GLOBALES DEL COMPONENTE =============
  // Estados de UI
  const [activeTab, setActiveTab] = useState("orders");
  
  // Estados del usuario
  const [user, setUser] = useState(null); // Usuario autenticado
  const [profile, setProfile] = useState(null); // Perfil del usuario (nombre, rol, etc.)
  
  // Estados de órdenes
  const [orders, setOrders] = useState([]); // Lista de todas las órdenes asignadas al usuario
  const [loading, setLoading] = useState(true); // Indica si se están cargando órdenes
  const [ordersLoadError, setOrdersLoadError] = useState(false);
  const [paidTodayOrderIds, setPaidTodayOrderIds] = useState([]);
  const [paidTodayLoading, setPaidTodayLoading] = useState(true);
  const [paidTodayError, setPaidTodayError] = useState(false);
  const paidTodayInitializedRef = useRef(false);
  const [paidTodayRevision, setPaidTodayRevision] = useState(0);
  const orderFetchSequenceRef = useRef(0);
  const orderSnapshotRevisionRef = useRef(0);
  const orderFetchLoadingSequenceRef = useRef(null);
  const ordersInitializedRef = useRef(false);
  const quoteUserIdRef = useRef(null);
  const [selectedOrder, setSelectedOrder] = useState(null); // Orden actualmente abierta en el modal
  const [paymentModalOrder, setPaymentModalOrder] = useState(null); // Orden actualmente abierta en el modal de pago
  const [paymentModalOrderRemoteMissing, setPaymentModalOrderRemoteMissing] = useState(false);
  
  // Estados para archivo
  const [archivingOrder, setArchivingOrder] = useState(null); // Orden que se va a archivar
  const [archiveLoading, setArchiveLoading] = useState(false); // Indica si se está archivando
  
  // Estados para devolución
  const [returningOrder, setReturningOrder] = useState(null); // Orden que se va a devolver
  const [returnLoading, setReturnLoading] = useState(false); // Indica si se está devolviendo
  
  // Estados de pago
  const [paymentSaving, setPaymentSaving] = useState(false); // Indica si se está guardando pago
  const [productionAuthorizationSaving, setProductionAuthorizationSaving] = useState(false);
  
  // Estados de búsqueda y filtrado
  const [search, setSearch] = useState(""); // Texto de búsqueda
  const [filterType, setFilterType] = useState("all"); // Filtro por tipo de orden
  const [filterStatus, setFilterStatus] = useState("all"); // Filtro por estado de orden
  const [filterPayment, setFilterPayment] = useState("all"); // Filtro por estado de pago
  const [filterDate, setFilterDate] = useState("all"); // Filtro por fecha
  const [filterClient, setFilterClient] = useState("all"); // Filtro por cliente registrado
  const [filterSeller, setFilterSeller] = useState("all"); // Filtro por vendedor responsable
  const [filterOverdue, setFilterOverdue] = useState("all");
  const [filterArchive, setFilterArchive] = useState("all");

  const [viewMode, setViewMode] = useState("cards");
  const [clients, setClients] = useState([]);
  const [clientsLoading, setClientsLoading] = useState(true);
  const clientsInitializedRef = useRef(false);
  const clientsFetchSequenceRef = useRef(0);
  const [clientLinkOrder, setClientLinkOrder] = useState(null);
  const [clientLinkSelection, setClientLinkSelection] = useState(null);
  const [clientLinkLoading, setClientLinkLoading] = useState(false);
  const [accountsReceivable, setAccountsReceivable] = useState([]);
  const [accountsReceivableLoading, setAccountsReceivableLoading] = useState(true);
  const [accountsReceivableError, setAccountsReceivableError] = useState("");
  const creditInitializedRef = useRef(false);
  const creditFetchSequenceRef = useRef(0);
  const creditReminderFetchSequenceRef = useRef(0);
  const creditSettlementLock = useRef(false);
  const creditReminderSaveLock = useRef(false);
  const creditReminderAckLock = useRef(false);
  const [creditSettlementError, setCreditSettlementError] = useState("");
  const [creditContextOrderId, setCreditContextOrderId] = useState(null);
  const [creditActorNames, setCreditActorNames] = useState({});
  const [creditListPage, setCreditListPage] = useState(1);
  const [creditSearch, setCreditSearch] = useState("");
  const [creditStatusFilter, setCreditStatusFilter] = useState("open");
  const [creditView, setCreditView] = useState("list");
  const [creditDisplayMode, setCreditDisplayMode] = useState("cards");
  const [creditDetailClientId, setCreditDetailClientId] = useState(null);
  const [selectedCreditOrderIds, setSelectedCreditOrderIds] = useState({});
  const [creditSettlementTarget, setCreditSettlementTarget] = useState(null);
  const [creditSettlementNotes, setCreditSettlementNotes] = useState("");
  const [creditSettlementLoading, setCreditSettlementLoading] = useState(false);
  const [creditCustomReminders, setCreditCustomReminders] = useState([]);
  const [creditReminderLoadError, setCreditReminderLoadError] = useState("");
  const [creditReminderTarget, setCreditReminderTarget] = useState(null);
  const [creditReminderForm, setCreditReminderForm] = useState({ remind_at: "", note: "", orderIds: [] });
  const [creditReminderSaving, setCreditReminderSaving] = useState(false);
  const [creditReminderDismissedIds, setCreditReminderDismissedIds] = useState([]);
  const [creditReminderCompletingId, setCreditReminderCompletingId] = useState(null);
  const [creditReminderNow, setCreditReminderNow] = useState(null);
  const [creditPendingAlertDue, setCreditPendingAlertDue] = useState(false);
  const [creditPendingAlertLoading, setCreditPendingAlertLoading] = useState(true);
  const [creditPendingAlertSaving, setCreditPendingAlertSaving] = useState(false);
  const creditReminderServerClockRef = useRef(null);
  
  // Directorio de vendedores (cache para no hacer múltiples queries)
  const [sellerDirectory, setSellerDirectory] = useState({});

  // Paginación
  const [page, setPage] = useState(1);
  const cardGridRef = useRef(null);
  const [cardGridColumns, setCardGridColumns] = useState(1);
  const previousCardGridColumnsRef = useRef(1);

  // Hook personalizado para notificaciones y alertas
  const notif = useNotifications(user?.id);
  const orderReviews = useOrderEventReviews(user?.id);
  const orderReturns = useOrderReturnHandoffs(user?.id);
  const newOrderAssignments = useNewOrderAssignments(user?.id, "quote");
  const pendingOrderReviews = orderReviews.pendingByOrder;
  const pendingNewAssignments = newOrderAssignments.pendingByOrder;
  const selectedOrderReview = selectedOrder ? pendingOrderReviews[selectedOrder.id] || null : null;

  // ============= EFECTO 1: VALIDAR SESIÓN Y ROL =============
  // Se ejecuta una sola vez al montar el componente
  // Verifica que:
  // 1. El usuario esté autenticado
  // 2. El usuario tenga el rol "quote"
  // Si no cumple, lo redirige al login
  useEffect(() => {
    const nextUser = authUser || null;
    if (quoteUserIdRef.current !== nextUser?.id) {
      quoteUserIdRef.current = nextUser?.id || null;
      creditFetchSequenceRef.current += 1;
      creditReminderFetchSequenceRef.current += 1;
      orderFetchSequenceRef.current += 1;
      orderSnapshotRevisionRef.current += 1;
      orderFetchLoadingSequenceRef.current = null;
      clientsFetchSequenceRef.current += 1;
      creditInitializedRef.current = false;
      clientsInitializedRef.current = false;
      paidTodayInitializedRef.current = false;
      setAccountsReceivable([]);
      setAccountsReceivableLoading(Boolean(nextUser?.id));
      setAccountsReceivableError("");
      setClients([]);
      setClientsLoading(Boolean(nextUser?.id));
      setPaidTodayOrderIds([]);
      setPaidTodayLoading(Boolean(nextUser?.id));
      setPaidTodayError(false);
      setCreditCustomReminders([]);
      setCreditReminderLoadError("");
      setSelectedCreditOrderIds({});
      setCreditSettlementTarget(null);
      setCreditReminderTarget(null);
      setCreditContextOrderId(null);
      setCreditDetailClientId(null);
      setCreditView("list");
      setCreditReminderDismissedIds([]);
      ordersInitializedRef.current = false;
      setOrders([]);
      setSelectedOrder(null);
      setPaymentModalOrder(null);
      setPaymentModalOrderRemoteMissing(false);
      setOrdersLoadError(false);
      setLoading(Boolean(nextUser?.id));
    }
    setUser(nextUser);
    setProfile(authProfile || null);
  }, [authProfile, authUser]);

  const showCreditFeedback = useCallback((variant, title, message) => {
    showCreditActionFeedback(notif, {
      variant,
      title,
      message,
      eventKind: "quote_credit_feedback",
    });
  }, [notif]);

  const fetchClients = useCallback(async () => {
    const sequence = ++clientsFetchSequenceRef.current;
    if (!clientsInitializedRef.current) setClientsLoading(true);
    try {
      const data = await loadClients(supabase, { onError: error => { throw error; } });
      if (sequence !== clientsFetchSequenceRef.current) return;
      clientsInitializedRef.current = true;
      setClients(Array.isArray(data) ? data : []);
    } catch (error) {
      console.warn("No se pudieron cargar clientes para caja:", error?.message || error);
    } finally {
      if (sequence === clientsFetchSequenceRef.current) setClientsLoading(false);
    }
  }, []);

  const handleClientSearch = useCallback(async (query) => searchClients(supabase, query), []);

  const fetchAccountsReceivable = useCallback(async () => {
    const sequence = ++creditFetchSequenceRef.current;
    // Loading describes the first snapshot only. Realtime refreshes keep the
    // previous snapshot visible and recover a prior error only on success.
    if (!creditInitializedRef.current) setAccountsReceivableLoading(true);
    try {
      const receivables = await loadQuoteCreditWorkspace(supabase);
      if (sequence !== creditFetchSequenceRef.current) return null;
      creditInitializedRef.current = true;
      setAccountsReceivable(receivables);
      setAccountsReceivableError("");
      return receivables.map(normalizeCreditRow);
    } catch (error) {
      if (sequence !== creditFetchSequenceRef.current) return null;
      console.warn("No se pudieron cargar cuentas por cobrar para caja:", error?.message || error);
      setAccountsReceivableError(toUserMessage(error, "No se pudieron cargar las cuentas por cobrar. Reintenta para actualizar los datos.", { context: "quote-credit-workspace" }).message);
      return null;
    } finally {
      if (sequence === creditFetchSequenceRef.current) setAccountsReceivableLoading(false);
    }
  }, []);

  const fetchCreditCustomReminders = useCallback(async () => {
    const sequence = ++creditReminderFetchSequenceRef.current;
    if (!user?.id) {
      setCreditCustomReminders([]);
      return { ok: false };
    }

    try {
      const reminders = [];
      const pageSize = 200;
      let cursor = null;
      for (;;) {
        let query = supabase.from("credit_custom_reminders")
          .select("id,created_by,client_id,remind_at,note,status,last_shown_at,acknowledged_at,created_at,updated_at,visibility_scope,notified_at,acknowledged_by,updated_by")
          .in("status", ["scheduled", "due"])
          .order("id", { ascending: true }).limit(pageSize);
        if (cursor) query = query.gt("id", cursor);
        const { data, error } = await query;
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error("No se pudo obtener los recordatorios.");
        reminders.push(...data);
        if (data.length < pageSize) break;
        const nextCursor = data.at(-1)?.id;
        if (!nextCursor || nextCursor === cursor) throw new Error("No se pudo completar la carga de recordatorios.");
        cursor = nextCursor;
      }

      if (sequence !== creditReminderFetchSequenceRef.current) return;
      setCreditCustomReminders(Array.isArray(reminders) ? reminders : []);
      setCreditReminderLoadError("");
      return { ok: true, reminders };
    } catch (error) {
      if (!String(error?.message || "").includes("credit_custom_reminders")) {
        console.warn("No se pudieron cargar recordatorios de credito en caja:", error?.message || error);
      }
      if (sequence === creditReminderFetchSequenceRef.current) setCreditReminderLoadError("No se pudieron actualizar los recordatorios. Reintenta antes de modificarlos.");
      return { ok: false };
    }
  }, [user?.id]);

  const dispatchDueCreditReminderNotifications = useCallback(async () => {
    if (!user?.id) return;

    try {
      const { error } = await supabase.rpc("dispatch_due_credit_reminder_notifications");
      if (error) throw error;
    } catch (error) {
      if (!String(error?.message || "").includes("dispatch_due_credit_reminder_notifications")) {
        console.warn("No se pudieron emitir notificaciones de recordatorios en caja:", error?.message || error);
      }
    }
  }, [user?.id]);

  const syncCreditReminderServerTime = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_server_time");
    if (error) {
      console.warn("No se pudo sincronizar la hora del servidor para recordatorios de caja:", error.message || error);
      return null;
    }

    const serverTimeValue = Array.isArray(data) ? data[0] : data;
    const serverNowMs = new Date(serverTimeValue).getTime();
    if (!Number.isFinite(serverNowMs)) {
      console.warn("La hora del servidor para recordatorios de caja no es valida:", serverTimeValue);
      return null;
    }

    const nextClock = {
      serverNowMs,
      clientMonotonicMs: getMonotonicNow(),
    };

    creditReminderServerClockRef.current = nextClock;
    setCreditReminderNow(getCreditReminderServerNow(nextClock));
    return nextClock;
  }, []);

  useEffect(() => {
    if (!user?.id) {
      creditReminderServerClockRef.current = null;
      setCreditReminderNow(null);
      return undefined;
    }

    syncCreditReminderServerTime();

    const interval = setInterval(() => {
      const serverNow = getCreditReminderServerNow(creditReminderServerClockRef.current);
      if (serverNow !== null) {
        setCreditReminderNow(serverNow);
      }
    }, CREDIT_REMINDER_FALLBACK_CHECK_MS);

    const resyncInterval = setInterval(() => {
      syncCreditReminderServerTime();
    }, CREDIT_REMINDER_SERVER_TIME_RESYNC_MS);

    return () => {
      clearInterval(interval);
      clearInterval(resyncInterval);
    };
  }, [syncCreditReminderServerTime, user?.id]);

  const handleConfirmClientLink = async () => {
    if (!clientLinkOrder?.id || !clientLinkSelection?.id) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Cliente requerido",
        orderTitle: clientLinkOrder?.client_name || clientLinkOrder?.description || "Orden heredada",
        message: "Debes seleccionar un cliente registrado.",
      });
      return { ok: false };
    }

    const orderToLink = orders.find(item => item.id === clientLinkOrder.id) || selectedOrder || clientLinkOrder;
    if (orderToLink?.client_id) {
      setClientLinkOrder(null);
      setClientLinkSelection(null);
      setSelectedOrder(orderToLink);
      return;
    }

    setClientLinkLoading(true);
    const { data: linkedOrder, error } = await supabase
      .rpc("quote_link_order_client", {
        p_order_id: orderToLink.id,
        p_client_id: clientLinkSelection.id,
      });
    setClientLinkLoading(false);

    if (error || !linkedOrder) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Cliente no vinculado",
        orderTitle: clientLinkOrder.client_name || clientLinkOrder.description || `Orden #${clientLinkOrder.id?.slice(0, 8).toUpperCase()}`,
        message: toUserMessage(error, "No se pudo vincular la orden al cliente registrado.", { context: "page-quote" }).message,
      });
      return;
    }

    setOrders(prev => prev.map(item => item.id === linkedOrder.id ? linkedOrder : item));
    setSelectedOrder(linkedOrder);
    setClientLinkOrder(null);
    setClientLinkSelection(null);
    notif.showActionNotification({
      type: "info",
      title: "Cliente vinculado",
      message: `Orden vinculada a "${linkedOrder.client_name}" correctamente.`,
      metadata: { event_kind: "order_client_linked", order_id: linkedOrder.id, client_id: linkedOrder.client_id, variant: "success" },
    });
  };

  const fetchOrders = async (...args) => fetchOrdersImpl(...args);
  const fetchOrdersRef = useRef(fetchOrders);

  const fetchOrderWithProductionFiles = useCallback(async (orderId) => {
    if (!orderId) return null;

    const { data, error } = await supabase
      .from("orders")
      .select(QUOTE_ORDER_SELECT)
      .eq("id", orderId)
      .single();

    if (error) {
      console.warn("No se pudo hidratar la orden con archivos de produccion:", error?.message || error);
      return null;
    }

    return data || null;
  }, []);

  useEffect(() => {
    fetchOrdersRef.current = fetchOrders;
  });

  const refreshQuoteOrdersSilently = useCallback(async (changeSet) => {
    if (!user?.id) return;
    const tables = changeSet?.tables;
    const refreshAll = !tables?.size;
    const ordersChanged = refreshAll || tables.has("orders");
    const clientsChanged = refreshAll || tables.has("clients");
    const productionFilesChanged = refreshAll || tables.has("order_production_files");
    if (ordersChanged || tables.has("order_events")) setPaidTodayRevision(revision => revision + 1);
    // Shared Caja broadcasts for receivables and reminders arrive as orders.
    await Promise.all([
      (ordersChanged || productionFilesChanged) && fetchOrdersRef.current(user.id, true),
      (ordersChanged || clientsChanged || tables.has("accounts_receivable")) && fetchAccountsReceivable(),
      (ordersChanged || tables.has("credit_custom_reminders")) && fetchCreditCustomReminders(),
      clientsChanged && fetchClients(),
    ]);
  }, [user?.id, fetchAccountsReceivable, fetchCreditCustomReminders, fetchClients]);

  useOrdersRealtimeSync({
    userId: user?.id,
    scope: "quote",
    refreshOrders: refreshQuoteOrdersSilently,
    tables: ["orders", "accounts_receivable", "clients", "credit_custom_reminders", "order_production_files", "order_events"],
  });

  const applyCreditToOrder = async (order) => {
    if (!order?.client_id) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Cliente requerido",
        orderTitle: order?.client_name || order?.description || `Orden #${order?.id?.slice(0, 8).toUpperCase()}`,
        message: "Para crear una orden a crédito, el cliente debe estar registrado.",
      });
      return { ok: false };
    }

    setPaymentSaving(true);
    const { data: updatedOrder, error } = await supabase
        .rpc("mark_order_as_credit", {
          p_order_id: order.id,
          p_due_date: null,
          p_expected_updated_at: order.updated_at,
        });
    if (error || !updatedOrder) {
      setPaymentSaving(false);
      if (isOrderStaleError(error)) return { ok: false, code: "ORDER_STALE" };
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Crédito no aprobado",
        orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
        message: toUserMessage(error, "No se pudo aprobar el pago a crédito.", { context: "page-quote" }).message,
      });
      return { ok: false };
    }

    const hydratedOrder = await fetchOrderWithProductionFiles(updatedOrder.id);
    setPaymentSaving(false);

    const nextOrder = mergeOrderWithProductionFiles(order, hydratedOrder || updatedOrder);
    setOrders(prev => prev.map(item => item.id === nextOrder.id ? mergeOrderWithProductionFiles(item, nextOrder) : item));
    setSelectedOrder(previous => previous?.id === nextOrder.id ? nextOrder : previous);
    setPaymentModalOrder(previous => previous?.id === nextOrder.id ? nextOrder : previous);
    await fetchAccountsReceivable();
    return { ok: true, order: nextOrder };
  };

  // ============= EFECTO 2: SUSCRIPCIÓN EN TIEMPO REAL Y REFRESCO =============
  // Se ejecuta cuando el user cambia
  // Este es el corazón del sistema de actualización en tiempo real:
  // 1. Carga las órdenes asignadas al usuario
  // 2. Se suscribe a cambios en la tabla "orders"
  // 3. Si una orden asignada a este usuario cambia, recarga la lista
  // 4. Si la página pierde y recupera el foco, recarga las órdenes
  // Esto asegura que el usuario siempre vea datos actualizados sin necesidad de F5
  useEffect(() => {
    if (!user?.id) return undefined;

    // Carga inicial de órdenes
    fetchOrdersRef.current(user.id);
    fetchClients();
    fetchAccountsReceivable();
    dispatchDueCreditReminderNotifications();
    fetchCreditCustomReminders();
    
  }, [dispatchDueCreditReminderNotifications, fetchAccountsReceivable, fetchClients, fetchCreditCustomReminders, user?.id]);


  // ============= FUNCIÓN: SINCRONIZAR DIRECTORIO DE VENDEDORES =============
  // Carga los nombres de los vendedores desde la tabla "profiles"
  // Evita múltiples queries a BD usando un cache (sellerDirectory)
  // Se ejecuta automáticamente después de cargar órdenes
  const syncSellerDirectory = async (ordersToSync, isCurrentRequest = () => true) => {
    // Extrae IDs únicos de vendedores de las órdenes
    const sellerIds = [...new Set(
      (ordersToSync || [])
        .map(order => resolveSellerId(order))
        .filter(Boolean)
    )];

    if (sellerIds.length === 0) return;

    // Solo consulta vendedores que aún no están en el cache
    const missingSellerIds = sellerIds.filter(id => !sellerDirectory[id]);
    if (missingSellerIds.length === 0) return;

    // Query a BD para obtener nombres de vendedores
    const { data, error } = await listProfileNames(missingSellerIds);

    if (!error && Array.isArray(data) && isCurrentRequest()) {
      // Actualiza el cache con los nuevos vendedores
      setSellerDirectory(prev => ({
        ...prev,
        ...Object.fromEntries(data.map(profile => [profile.id, profile.name || "Vendedor"]))
      }));
    }
  };

  // ============= FUNCIÓN: CARGAR ÓRDENES DEL USUARIO =============
  async function fetchOrdersImpl(quoteUserId, silent = false) {
    const requestSequence = ++orderFetchSequenceRef.current;
    if (!silent) {
      orderFetchLoadingSequenceRef.current = requestSequence;
      setLoading(true);
    }

    try {
      const { data, error } = await supabase
        .from("orders")
        .select(QUOTE_ORDER_SELECT)
        .eq("quote_id", quoteUserId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      if (requestSequence !== orderFetchSequenceRef.current) return;

      const fetchedOrders = (data || []).filter(order => isOrderAssignedToQuote(order, quoteUserId));
      orderSnapshotRevisionRef.current += 1;
      setOrdersLoadError(false);
      applyOrdersSnapshot({
        orders: fetchedOrders,
        setOrders,
        setSelectedOrder,
        openOrderSetters: [setPaymentModalOrder],
        preserveMissingOpenOrders: true,
        preserveOpenOrderState: false,
      });
      ordersInitializedRef.current = true;
      try {
        await syncSellerDirectory(fetchedOrders, () => requestSequence === orderFetchSequenceRef.current);
      } catch {
        if (requestSequence === orderFetchSequenceRef.current) {
          console.warn("No se pudo sincronizar el directorio de vendedores de caja.");
        }
      }
    } catch {
      if (requestSequence === orderFetchSequenceRef.current) {
        console.warn("No se pudieron cargar las órdenes asignadas a caja.");
        setOrdersLoadError(true);
      }
    } finally {
      if (requestSequence === orderFetchSequenceRef.current
        && orderFetchLoadingSequenceRef.current !== null
        && orderFetchLoadingSequenceRef.current <= requestSequence) {
        orderFetchLoadingSequenceRef.current = null;
        setLoading(false);
      }
    }
  }

  // ============= FUNCIÓN: ABRIR DETALLE DE ORDEN =============
  // Renderiza el detalle con los datos disponibles y actualiza el registro en segundo plano.
  const handleViewOrder = async (order) => {
    const actorId = quoteUserIdRef.current;
    const snapshotRevision = orderSnapshotRevisionRef.current;
    setSelectedOrder(order);
    if (pendingNewAssignments[order.id]) {
      void newOrderAssignments.acknowledgeOrder(order.id);
    }

    try {
      const { data, error } = await supabase
        .from("orders")
        .select(OPERATIONAL_ORDER_COLUMNS)
        .eq("id", order.id)
        .single();
      if (error) throw error;
      if (!data || quoteUserIdRef.current !== actorId || orderSnapshotRevisionRef.current !== snapshotRevision) return;
      const nextOrder = { ...order, ...data };
      setSelectedOrder(current => current?.id === order.id && current.updated_at === order.updated_at ? { ...current, ...data } : current);
      void syncSellerDirectory([nextOrder]).catch((sellerSyncError) => {
        console.warn("No se pudo actualizar el vendedor del detalle de Caja:", sellerSyncError?.message || sellerSyncError);
      });
    } catch (error) {
      console.warn("No se pudo actualizar el detalle de Caja; se conservan los datos de la lista:", error?.message || error);
    }
  };

  // Push / notification landing: ?orderId= opens that order once the list is loaded.
  useOrderDeepLink({ orders, ready: !loading && !ordersLoadError, openOrder: handleViewOrder });

  const handleOpenPayment = async (order) => {
    if (!order?.id) return;
    const actorId = quoteUserIdRef.current;
    const snapshotRevision = orderSnapshotRevisionRef.current;
    setPaymentModalOrderRemoteMissing(false);
    setPaymentModalOrder(order);
    try {
      const { data, error } = await supabase.from("orders").select(QUOTE_ORDER_SELECT).eq("id", order.id).single();
      if (error) throw error;
      if (!data || quoteUserIdRef.current !== actorId || orderSnapshotRevisionRef.current !== snapshotRevision) return;
      setPaymentModalOrder(current => current?.id === order.id && current.updated_at === order.updated_at ? mergeOrderWithProductionFiles(current, data) : current);
      if (data.updated_at !== order.updated_at || !isOrderAssignedToQuote(data, actorId)) {
        void fetchOrdersRef.current(actorId, true);
      }
      void syncSellerDirectory([data]).catch(() => {});
    } catch (error) {
      console.warn("No se pudo actualizar la información de pago de Caja:", error?.message || error);
    }
  };

  const handleConfirmPaymentFromModal = async (paymentData) => {
    if (!paymentModalOrder) return { ok: false };
    if (paymentModalOrderRemoteMissing || !orders.some(order => order.id === paymentModalOrder.id)
      || paymentData.expectedUpdatedAt !== (paymentModalOrder.updated_at || null)) return { ok: false, code: "ORDER_STALE" };

    if (paymentData.isProductionPartialResolution) {
      const result = await handleResolveProductionPartialPayment(paymentModalOrder, paymentData);
      if (result?.ok) {
        setPaymentModalOrderRemoteMissing(false);
        setPaymentModalOrder(null);
      }
      return result;
    }

    if (!paymentData.isPaymentCorrection && !paymentData.paymentStatus) {
      // Solo código de facturación: se guarda y la orden sigue pendiente de pago.
      if (!paymentData.invoiceOnly) return { ok: false, message: "Selecciona el estado del pago." };
      const result = await handleAssignInvoiceCode(paymentModalOrder, paymentData.invoiceNumber, { syncPaymentModal: false });
      if (result?.ok) {
        setPaymentModalOrderRemoteMissing(false);
        setPaymentModalOrder(null);
      }
      return result;
    }

    if (!paymentData.isPaymentCorrection && paymentData.paymentStatus === PAYMENT_STATUS.PAID) {
      const result = await handleSaveCashierPayment(paymentModalOrder, paymentData);
      if (result?.ok) setPaymentModalOrder(null);
      return result;
    }

    if (!paymentData.isPaymentCorrection) {
      const result = await handleSaveCashierPayment(paymentModalOrder, paymentData);
      if (result?.ok) setPaymentModalOrder(null);
      return result;
    }

    const result = await handleConfirmPayment({
      ...paymentData,
      order: paymentModalOrder,
    });

    if (result?.ok) {
      setPaymentModalOrderRemoteMissing(false);
      setPaymentModalOrder(null);
    }

    return result;
  };

  const handleAssignInvoiceCode = async (order, invoiceNumber, { syncPaymentModal = true } = {}) => {
    if (!order?.id || !String(invoiceNumber || "").trim() || order.payment_status !== PAYMENT_STATUS.PENDING) {
      return { ok: false, message: "El código solo puede asignarse a órdenes pendientes de pago." };
    }
    setPaymentSaving(true);
    try {
      const { data, error } = await supabase.rpc("quote_assign_invoice_code", {
        p_order_id: order.id,
        p_invoice_number: String(invoiceNumber).trim(),
        p_expected_updated_at: order.updated_at,
      });
      if (error || !data) {
        if (isOrderStaleError(error)) return { ok: false, code: "ORDER_STALE" };
        const message = error?.message || "No se pudo guardar el código de facturación.";
        notif.showActionNotification({ type: "order_cancelled", label: "Código no guardado", orderTitle: order.client_name || `Orden #${order.id.slice(0, 8).toUpperCase()}`, message });
        return { ok: false, message };
      }
      const nextOrder = { ...order, ...data };
      setOrders((current) => current.map((item) => item.id === nextOrder.id ? { ...item, ...nextOrder } : item));
      setSelectedOrder((current) => current?.id === nextOrder.id ? { ...current, ...nextOrder } : current);
      if (syncPaymentModal) setPaymentModalOrder((current) => current?.id === nextOrder.id ? { ...current, ...nextOrder } : current);
      return { ok: true, order: nextOrder };
    } catch (error) {
      const message = error?.message || "No se pudo guardar el código de facturación.";
      notif.showActionNotification({ type: "order_cancelled", label: "Código no guardado", orderTitle: order.client_name || `Orden #${order.id.slice(0, 8).toUpperCase()}`, message });
      return { ok: false, message };
    } finally {
      setPaymentSaving(false);
    }
  };

  const handleResolveProductionPartialPayment = async (order, { paymentStatus }) => {
    if (!canResolveProductionPartialPayment(order, user?.id, profile)
      || ![PAYMENT_STATUS.PAID, PAYMENT_STATUS.CREDIT].includes(paymentStatus)) return { ok: false };

    if (paymentStatus === PAYMENT_STATUS.CREDIT && (!order.client_id || !String(order.invoice_number || "").trim())) {
      return { ok: false };
    }

    setPaymentSaving(true);
    try {
      const { data, error } = await supabase.rpc("quote_resolve_production_partial_payment_cashier", {
        p_order_id: order.id,
        p_target_status: paymentStatus,
        p_expected_updated_at: order.updated_at,
      });
      if (error || !data) {
        if (isOrderStaleError(error)) {
          setPaymentModalOrderRemoteMissing(true);
          const { data: latest } = await supabase.from("orders").select(QUOTE_ORDER_SELECT).eq("id", order.id).maybeSingle();
          if (latest) {
            setPaymentModalOrder(latest);
            setSelectedOrder((current) => current?.id === latest.id ? latest : current);
            setOrders((current) => current.map((item) => item.id === latest.id ? latest : item));
          }
          return { ok: false, code: "ORDER_STALE" };
        }
        notif.showActionNotification({ type: "order_cancelled", label: "No se pudo resolver el pago", orderTitle: order.client_name || `Orden #${order.id.slice(0, 8).toUpperCase()}`, message: toUserMessage(error, "La orden ya no cumple las condiciones para completar este pago.", { context: "page-quote" }).message });
        return { ok: false };
      }

      const hydratedOrder = await fetchOrderWithProductionFiles(data.id);
      const nextOrder = mergeOrderWithProductionFiles(order, hydratedOrder || data);
      setOrders((current) => current.map((item) => item.id === nextOrder.id ? nextOrder : item));
      setSelectedOrder((current) => current?.id === nextOrder.id ? nextOrder : current);
      if (paymentStatus === PAYMENT_STATUS.CREDIT) {
        await Promise.all([fetchOrdersRef.current(user?.id, true), fetchAccountsReceivable()]);
      }
      return { ok: true, order: nextOrder };
    } catch (error) {
      const message = error?.message || "No se pudo resolver el pago. Reintenta.";
      notif.showActionNotification({ type: "order_cancelled", label: "No se pudo resolver el pago", orderTitle: order.client_name || `Orden #${order.id.slice(0, 8).toUpperCase()}`, message });
      return { ok: false, message };
    } finally {
      setPaymentSaving(false);
    }
  };

  const handleSaveCashierPayment = async (order, { paymentStatus, invoiceNumber }) => {
    const normalizedInvoiceNumber = String(invoiceNumber || "").trim();
    const storedInvoiceNumber = String(order?.invoice_number || "").trim();
    const invoiceChanged = normalizedInvoiceNumber !== storedInvoiceNumber;
    const canAssignInvoice = order?.payment_status === PAYMENT_STATUS.PENDING
      && order?.invoice_assignment_mode === "cashier";
    if (!order?.id || !paymentStatus || !normalizedInvoiceNumber || (invoiceChanged && !canAssignInvoice)) {
      return { ok: false, message: "Registra el código de facturación para guardar el estado del pago." };
    }
    // Pagado asigna código y pago en una sola transacción (RPC). Parcial/Crédito
    // guardan primero el código y enseguida el pago, todo con un solo clic.
    let workingOrder = order;
    if (invoiceChanged && paymentStatus !== PAYMENT_STATUS.PAID) {
      const assigned = await handleAssignInvoiceCode(order, normalizedInvoiceNumber, { syncPaymentModal: false });
      if (!assigned?.ok) return assigned;
      workingOrder = assigned.order;
    }
    const codeAlreadySaved = workingOrder !== order;
    const failWithSavedCode = (result) => {
      if (codeAlreadySaved) setPaymentModalOrder((current) => current?.id === workingOrder.id ? { ...current, ...workingOrder } : current);
      return codeAlreadySaved ? { ...result, order: workingOrder } : result;
    };
    setPaymentSaving(true);
    try {
      const { data, error } = await supabase.rpc("quote_save_cashier_payment", {
        p_order_id: workingOrder.id,
        p_invoice_number: normalizedInvoiceNumber,
        p_payment_status: paymentStatus,
        p_expected_updated_at: workingOrder.updated_at,
      });
      if (error || !data) {
        if (isOrderStaleError(error)) return failWithSavedCode({ ok: false, code: "ORDER_STALE" });
        const message = error?.message || "No se pudo guardar el pago.";
        notif.showActionNotification({ type: "order_cancelled", label: "No se pudo guardar el pago", orderTitle: order.client_name || `Orden #${order.id.slice(0, 8).toUpperCase()}`, message });
        return failWithSavedCode({ ok: false, message });
      }

      const hydratedOrder = await fetchOrderWithProductionFiles(data.id);
      const nextOrder = mergeOrderWithProductionFiles(order, hydratedOrder || data);
      setOrders((current) => current.map((item) => item.id === nextOrder.id ? mergeOrderWithProductionFiles(item, nextOrder) : item));
      setSelectedOrder((current) => current?.id === nextOrder.id ? nextOrder : current);
      setPaymentModalOrder((current) => current?.id === nextOrder.id ? nextOrder : current);
      if (paymentStatus === PAYMENT_STATUS.CREDIT) await fetchAccountsReceivable();
      return { ok: true, order: nextOrder };
    } catch (error) {
      const message = error?.message || "No se pudo guardar el pago.";
      notif.showActionNotification({ type: "order_cancelled", label: "No se pudo guardar el pago", orderTitle: order.client_name || `Orden #${order.id.slice(0, 8).toUpperCase()}`, message });
      return failWithSavedCode({ ok: false, message });
    } finally {
      setPaymentSaving(false);
    }
  };

  // ============= FUNCIÓN: CONFIRMAR PAGO DE ORDEN =============
  // Este es uno de los procesos más complejos:
  // 1. Valida que se haya subido un recibo si el pago es "Pagado"
  // 2. Valida que la imagen sea JPG o PNG válida
  // 3. Sube la imagen a Supabase Storage
  // 4. Actualiza la BD con el nuevo estado de pago y URL del recibo
  // 5. Notifica al usuario del resultado
  const handleConfirmPayment = async ({ order, receiptFile, paymentStatus, isPaymentCorrection = false }) => {
    const correctionIsEligible = canCorrectPaidPayment(order, user?.id, profile);
    if (isPaymentCorrection && (!correctionIsEligible || ![PAYMENT_STATUS.PENDING, PAYMENT_STATUS.PARTIAL].includes(paymentStatus))) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Corrección no permitida",
        orderTitle: order.client_name || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
        message: "Solo puedes corregir un pago confirmado antes de autorizar Producción y mientras la orden siga asignada a Caja.",
      });
      return { ok: false };
    }
    const persistedReceiptReference = hasVerifiedPaymentReceipt(order)
      ? getCanonicalPaymentReceiptCandidate(order)
      : "";
    const hasInvoiceCode = Boolean(String(order?.invoice_number || "").trim());
    // Validación inicial: si es pagado, debe haber recibo
    if (isPaymentPartial(order?.payment_status) && paymentStatus === PAYMENT_STATUS.PENDING) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Cambio no permitido",
        orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
        message: "Una orden con pago parcial solo puede mantenerse parcial o cambiarse a pagado.",
      });
      return { ok: false };
    }

    if (paymentStatus === PAYMENT_STATUS.CREDIT) {
      if (!hasInvoiceCode) {
        notif.showActionNotification({
          type: "order_cancelled",
          label: "Facturacion requerida",
          orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
          message: "La orden debe tener un numero de facturacion para vender a credito.",
        });
        return { ok: false };
      }

      if (!order?.client_id) {
        notif.showActionNotification({
          type: "order_cancelled",
          label: "Cliente requerido",
          orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
          message: "Para crear una orden a crédito, el cliente debe estar registrado.",
        });
        return { ok: false };
      }

      return applyCreditToOrder(order);
    }

    if (paymentStatus === PAYMENT_STATUS.PAID && !hasInvoiceCode) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Facturación requerida",
        orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
        message: "Debes registrar el código de facturación antes de marcar la orden como pagada.",
      });
      return { ok: false };
    }

    setPaymentSaving(true);
    try {
      let invoicePaymentUrl = isPaymentCorrection ? null : (paymentStatus === PAYMENT_STATUS.PAID ? persistedReceiptReference : null);

      // PASO 1: Si hay archivo, validar formato y subir a Storage
      if (receiptFile) {
        // Validar que sea una imagen válida (JPG/PNG, tamaño razonable)
        const validation = await validateReceiptFile(receiptFile);

        if (!validation.isValid) {
          const message = validation.error || "La imagen no cumple con los requisitos. Asegurate de que sea una imagen valida.";
          notif.showActionNotification({
            type: "order_cancelled",
            label: "Imagen inválida",
            orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
            message,
          });
          return { ok: false, receiptError: message, message };
        }

        // Construir ruta: /order-{orderId}/payment-{timestamp}.jpg
        const filePath = buildPaymentReceiptPath(order.id, receiptFile.name);

        try {
          // Subir a Storage en el bucket "payment-invoice" (compartido con módulo Admin)
          invoicePaymentUrl = await uploadOrderAsset({
            bucket: "payment-invoice",
            path: filePath,
            file: receiptFile,
          });

          if (!invoicePaymentUrl) {
            const message = "No se pudo obtener la URL de la imagen. Intentalo nuevamente.";
            notif.showActionNotification({
              type: "order_cancelled",
              label: "Error al subir",
              orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
              message,
            });
            return { ok: false, receiptError: message };
          }
        } catch (uploadError) {
          const message = uploadError?.message || "No se pudo subir la imagen del comprobante. Intentalo nuevamente.";
          console.error("Error uploading image:", uploadError);
          notif.showActionNotification({
            type: "order_cancelled",
            label: "Error al subir",
            orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
            message,
          });
          return { ok: false, receiptError: message, message };
        }
      }

      // PASO 2: Actualizar BD con nuevo estado de pago
      // El campo "invoice_payment" es estándar y se usa en Admin también
      const updatePayload = {
        payment_status: paymentStatus,
      };

      if (isPaymentCorrection) {
        updatePayload[INVOICE_PAYMENT_FIELD] = null;
      }

      if (paymentStatus === PAYMENT_STATUS.PARTIAL) {
        updatePayload[INVOICE_PAYMENT_FIELD] = null;
      }

      // Solo incluir invoice_payment si hay URL final de pago completo
      if (invoicePaymentUrl) {
        updatePayload[INVOICE_PAYMENT_FIELD] = invoicePaymentUrl;
      }

      const { data: updatedOrder, error: updateError } = await supabase
          .rpc("quote_set_order_payment", {
            p_order_id: order.id,
            p_payment_status: updatePayload.payment_status,
            p_invoice_payment: updatePayload[INVOICE_PAYMENT_FIELD] || null,
            p_expected_updated_at: order.updated_at,
          });

      // Manejar errores de actualización
      if (updateError || !updatedOrder) {
        if (isOrderStaleError(updateError)) return { ok: false, code: "ORDER_STALE" };
        console.error("Error updating order:", updateError);
        notif.showActionNotification({
          type: "order_cancelled",
          label: isPaymentCorrection ? "Error al guardar corrección" : "Error al confirmar",
          orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
        message: updateError?.message || "No se pudo guardar los cambios de pago. Verifica la conexión a la base de datos.",
        });
        return { ok: false };
      }

      const hydratedOrder = await fetchOrderWithProductionFiles(updatedOrder.id);
      const nextOrder = mergeOrderWithProductionFiles(order, hydratedOrder || updatedOrder);

      setOrders(prev => prev.map(item => item.id === nextOrder.id ? mergeOrderWithProductionFiles(item, nextOrder) : item));
      setSelectedOrder(previous => previous?.id === nextOrder.id ? mergeOrderWithProductionFiles(previous, nextOrder) : previous);
      setPaymentModalOrder(previous => previous?.id === nextOrder.id ? mergeOrderWithProductionFiles(previous, nextOrder) : previous);
      return { ok: true, order: nextOrder };
    } catch (paymentError) {
      const message = paymentError?.message || "No se pudo procesar el pago. Intenta nuevamente.";
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al confirmar",
        orderTitle: order.client_name || order.description || `Orden #${order.id?.slice(0, 8).toUpperCase()}`,
        message,
      });
      return { ok: false, message };
    } finally {
      setPaymentSaving(false);
    }
  };

  const handleAuthorizeProduction = useCallback(async (order) => {
    if (!order?.id || productionAuthorizationSaving) return;
    setProductionAuthorizationSaving(true);
    const { data, error } = await supabase.rpc("authorize_order_for_production", {
      p_order_id: order.id,
      p_expected_updated_at: order.updated_at,
    });
    setProductionAuthorizationSaving(false);
    if (error || !data) {
      notif.showActionNotification({ type: "order_cancelled", label: "No se pudo autorizar", orderTitle: order.client_name || `Orden #${order.id.slice(0, 8).toUpperCase()}`, message: toUserMessage(error, "Verifica el pago y vuelve a intentarlo.", { context: "page-quote" }).message });
      return;
    }
    setOrders((previous) => previous.map((item) => item.id === data.id ? { ...item, ...data } : item));
    setSelectedOrder((previous) => previous?.id === data.id ? { ...previous, ...data } : previous);
    setPaymentModalOrder((previous) => previous?.id === data.id ? { ...previous, ...data } : previous);
  }, [notif, productionAuthorizationSaving]);

  // Archiva órdenes en el campo específico del rol Quote.
  const handleConfirmArchive = async () => {
    if (!archivingOrder) return;
    if (!canArchiveQuoteOrder(archivingOrder, user?.id)) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Archivado no permitido",
        orderTitle: archivingOrder.client_name || archivingOrder.description || `Orden #${archivingOrder.id?.slice(0, 8).toUpperCase()}`,
        message: "Solo puedes archivar órdenes con el pago confirmado.",
      });
      return;
    }

    setArchiveLoading(true);
    const { error } = await archiveOrder(archivingOrder, ARCHIVE_MODULES.QUOTE);
    setArchiveLoading(false);

    if (error) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al archivar",
        orderTitle: archivingOrder.client_name || archivingOrder.description || `Orden #${archivingOrder.id?.slice(0, 8).toUpperCase()}`,
        message: "No se pudo archivar la orden.",
      });
      return;
    }

    const nextOrder = { ...archivingOrder, is_archived_quote: true };
    setOrders(prev => prev.map(order => order.id === archivingOrder.id ? nextOrder : order));
    if (selectedOrder?.id === archivingOrder.id) {
      setSelectedOrder(nextOrder);
    }

    setArchivingOrder(null);
  };

  // Devuelve una orden al diseñador para correcciones.
  const handleConfirmReturn = async (reason) => {
    if (!returningOrder) return;

    setReturnLoading(true);
    const isExternalDesign = returningOrder.order_design_type === "EXTERNAL_DESING";
    const { data: updatedOrder, error } = await supabase.rpc("return_quote_order_for_correction", {
      p_order_id: returningOrder.id,
      p_reason: reason,
    });

    setReturnLoading(false);

    if (error) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al devolver",
        orderTitle: returningOrder.client_name || returningOrder.description || `Orden #${returningOrder.id?.slice(0, 8).toUpperCase()}`,
        message: isExternalDesign
          ? "No se pudo devolver la orden al vendedor."
          : "No se pudo devolver la orden al diseñador.",
      });
      return;
    }

    const nextOrder = updatedOrder || returningOrder;
    setOrders(prev => (
      isExternalDesign
        ? prev.filter(order => order.id !== returningOrder.id)
        : prev.map(order => order.id === returningOrder.id ? nextOrder : order)
    ));
    if (selectedOrder?.id === returningOrder.id) {
      setSelectedOrder(nextOrder);
    }

    setReturningOrder(null);
    await orderReturns.refresh();
  };

  const handleAcknowledgeReturn = async (handoff) => {
    if (!handoff?.id) return;
    const { error } = await supabase.rpc("acknowledge_order_return", { p_handoff_id: handoff.id });
    if (error) {
      showCreditFeedback("error", "No se pudo confirmar", error.message || "Intenta nuevamente.");
      return;
    }
    await orderReturns.refresh();
    await notif.refresh();
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/");
  };

  // Filtros principales del módulo, alineados con la lógica de Designer.
  const clientsById = useMemo(() => Object.fromEntries(clients.map(client => [client.id, client])), [clients]);

  const creditRows = useMemo(() => (
    accountsReceivable.filter(item => item?.client_id).map(normalizeCreditRow)
  ), [accountsReceivable]);

  const buildCreditClientGroups = useCallback((rows) => {
    const grouped = rows.reduce((acc, item) => {
      const clientKey = item.client_id;
      const current = acc[clientKey] || {
        client: item.client || { id: item.client_id, name: item.clientName, phone: item.clientPhone },
        invoices: [],
        pendingCount: 0,
        oldestIssuedAt: null,
        newestIssuedAt: null,
      };
      const issuedAt = item.creditIssuedAt || null;
      const issuedTime = issuedAt ? new Date(issuedAt).getTime() : null;
      const oldestTime = current.oldestIssuedAt ? new Date(current.oldestIssuedAt).getTime() : null;
      const newestTime = current.newestIssuedAt ? new Date(current.newestIssuedAt).getTime() : null;

      acc[clientKey] = {
        ...current,
        invoices: [...current.invoices, item],
        pendingCount: current.pendingCount + (isOpenCreditReceivable(item) ? 1 : 0),
        oldestIssuedAt: issuedTime && (!oldestTime || issuedTime < oldestTime) ? issuedAt : current.oldestIssuedAt,
        newestIssuedAt: issuedTime && (!newestTime || issuedTime > newestTime) ? issuedAt : current.newestIssuedAt,
      };
      return acc;
    }, {});

    return Object.values(grouped)
      .map(group => ({
        ...group,
        invoices: [...group.invoices].sort((a, b) => new Date(b.issued_at || b.created_at || 0) - new Date(a.issued_at || a.created_at || 0)),
        oldestOpenIssuedAt: getOldestOpenIssuedAt(group.invoices, isOpenCreditReceivable),
      }))
      .sort((a, b) => String(a.client?.name || "").localeCompare(String(b.client?.name || "")));
  }, []);

  const allCreditClientGroups = useMemo(() => buildCreditClientGroups(creditRows), [buildCreditClientGroups, creditRows]);

  // Plan 20261221-caja-credit-usability: the search matches any invoice of the client, the tabs classify clients.
  const creditSearchClientGroups = useMemo(() => {
    const q = normalizeText(creditSearch);
    if (!q) return allCreditClientGroups;
    const matchingClients = new Set(creditRows.filter(item => [
      item.clientName,
      item.clientPhone,
      item.invoiceNumber,
      item.order_id,
      item.order?.id,
    ].some(value => normalizeText(value).includes(q))).map(item => item.client_id));
    return allCreditClientGroups.filter(group => matchingClients.has(group.client.id));
  }, [allCreditClientGroups, creditRows, creditSearch]);

  const creditDetailClient = useMemo(() => (
    allCreditClientGroups.find(group => group.client?.id === creditDetailClientId) || null
  ), [allCreditClientGroups, creditDetailClientId]);

  const creditContextRow = creditRows.find(item => item.order_id === creditContextOrderId);
  const remindersByClient = useMemo(() => Object.fromEntries(creditCustomReminders.filter(item => item.visibility_scope === "cashier_shared").map(item => [item.client_id, item])), [creditCustomReminders]);
  const creditClientMatchesTab = useCallback((group, tab) => {
    const hasOpen = group.pendingCount > 0;
    if (tab === "open") return hasOpen;
    if (tab === "due") return hasOpen && remindersByClient[group.client.id]?.status === "due";
    if (tab === "clear") return !hasOpen;
    return true;
  }, [remindersByClient]);
  const creditClientTabCounts = useMemo(() => Object.fromEntries(["open", "due", "clear", "all"]
    .map(tab => [tab, creditSearchClientGroups.filter(group => creditClientMatchesTab(group, tab)).length])), [creditClientMatchesTab, creditSearchClientGroups]);
  const creditClientGroups = useMemo(() => creditSearchClientGroups
    .filter(group => creditClientMatchesTab(group, creditStatusFilter))
    .sort((left, right) => compareCreditClientUrgency(left, right, { isDue: group => remindersByClient[group.client.id]?.status === "due" })),
  [creditClientMatchesTab, creditSearchClientGroups, creditStatusFilter, remindersByClient]);
  const creditDataReady = !accountsReceivableLoading && !accountsReceivableError;
  const creditListTotalPages = Math.max(1, Math.ceil(creditClientGroups.length / PER_PAGE));
  const safeCreditListPage = Math.min(creditListPage, creditListTotalPages);
  const paginatedCreditGroups = creditClientGroups
    .slice((safeCreditListPage - 1) * PER_PAGE, safeCreditListPage * PER_PAGE);

  useEffect(() => { setCreditListPage(1); }, [creditSearch, creditStatusFilter, creditDisplayMode]);

  const creditActorIds = useMemo(() => [...new Set([
    ...creditRows.flatMap(item => [item.resolved_by, item.voided_by]),
    ...creditCustomReminders.flatMap(item => [item.created_by, item.updated_by, item.acknowledged_by]),
  ].filter(Boolean))].sort(), [creditRows, creditCustomReminders]);
  const creditActorIdsKey = creditActorIds.join(",");
  useEffect(() => {
    let active = true;
    const ids = creditActorIdsKey.split(",").filter(Boolean);
    async function loadActors() {
      const names = {};
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await listProfileNames(ids.slice(i, i + 100));
        if (!active) return;
        if (!error) (data || []).forEach(item => { names[item.id] = item.name; });
      }
      if (active) setCreditActorNames(names);
    }
    void loadActors().catch(() => {});
    return () => { active = false; };
  }, [creditActorIdsKey]);

  const creditPendingInvoicesCount = useMemo(() => (
    creditRows.filter(item => isOpenCreditReceivable(item)).length
  ), [creditRows]);

  const creditPendingClientCount = useMemo(() => (
    new Set(creditRows.filter(item => isOpenCreditReceivable(item)).map(item => item.client_id)).size
  ), [creditRows]);

  const creditPendingClientGroups = useMemo(() => (
    allCreditClientGroups.filter(group => group.pendingCount > 0)
  ), [allCreditClientGroups]);

  useEffect(() => {
    let active = true;
    if (!user?.id || creditPendingInvoicesCount === 0) {
      setCreditPendingAlertDue(false);
      setCreditPendingAlertLoading(false);
      return undefined;
    }

    setCreditPendingAlertLoading(true);
    supabase.rpc("credit_pending_alert_is_due")
      .then(({ data, error }) => {
        if (error) throw error;
        if (active) setCreditPendingAlertDue(data === true);
      })
      .catch(error => {
        console.warn("No se pudo consultar el aviso de créditos pendientes:", error?.message || error);
        if (active) setCreditPendingAlertDue(false);
      })
      .finally(() => {
        if (active) setCreditPendingAlertLoading(false);
      });

    return () => { active = false; };
  }, [creditPendingInvoicesCount, user?.id]);

  const acknowledgeCreditPendingAlert = async ({ review = false } = {}) => {
    setCreditPendingAlertSaving(true);
    try {
      const { error } = await supabase.rpc("acknowledge_credit_pending_alert");
      if (error) throw error;
      setCreditPendingAlertDue(false);
      if (review) {
        setActiveTab("credits");
        setCreditStatusFilter("open");
        setCreditView("list");
      }
    } catch (error) {
      showCreditFeedback("error", "No se pudo guardar el aviso", toUserMessage(error, "Intenta nuevamente.", { context: "quote-credit-alert" }).message);
    } finally {
      setCreditPendingAlertSaving(false);
    }
  };

  const creditCustomReminderRows = useMemo(() => (
    creditCustomReminders.map((reminder) => {
      const invoices = creditRows.filter(item => item.client_id === reminder.client_id && isOpenCreditReceivable(item));
      const client = clientsById[reminder.client_id] || invoices[0]?.client || { id: reminder.client_id, name: "Cliente sin nombre", phone: "" };

      return { ...reminder, client, invoices };
    })
  ), [clientsById, creditCustomReminders, creditRows]);

  const dueCreditCustomReminders = useMemo(() => {
    const dismissed = new Set(creditReminderDismissedIds);
    return creditCustomReminderRows
      .filter((reminder) => (
        ["scheduled", "due"].includes(reminder.status)
        && reminder.remind_at
        && creditReminderNow !== null
        && new Date(reminder.remind_at).getTime() <= creditReminderNow
        && !dismissed.has(`${reminder.id}:${reminder.updated_at}`)
        && reminder.invoices.length > 0
      ))
      .sort((a, b) => new Date(a.remind_at || 0) - new Date(b.remind_at || 0));
  }, [creditCustomReminderRows, creditReminderDismissedIds, creditReminderNow]);

  useEffect(() => {
    if (creditReminderNow === null) return undefined;

    const dismissed = new Set(creditReminderDismissedIds);
    const serverNow = getCreditReminderServerNow(creditReminderServerClockRef.current) ?? creditReminderNow;
    const nextReminderTime = creditCustomReminderRows
      .filter((reminder) => (
        ["scheduled", "due"].includes(reminder.status)
        && reminder.remind_at
        && !dismissed.has(`${reminder.id}:${reminder.updated_at}`)
      ))
      .map((reminder) => new Date(reminder.remind_at).getTime())
      .filter((time) => Number.isFinite(time))
      .sort((a, b) => a - b)
      .find((time) => time > serverNow);

    if (!nextReminderTime) return undefined;

    const delay = Math.min(Math.max(nextReminderTime - serverNow + 250, 0), CREDIT_REMINDER_MAX_TIMEOUT_MS);
    const timeout = setTimeout(async () => {
      await syncCreditReminderServerTime();
      await dispatchDueCreditReminderNotifications();
      fetchCreditCustomReminders();
    }, delay);

    return () => clearTimeout(timeout);
  }, [creditCustomReminderRows, creditReminderDismissedIds, creditReminderNow, dispatchDueCreditReminderNotifications, fetchCreditCustomReminders, syncCreditReminderServerTime]);

  const openCreditOrderIds = useMemo(() => new Set(
    creditRows.filter(canSettleCredit).map(item => item.order_id)
  ), [creditRows]);

  useEffect(() => {
    setSelectedCreditOrderIds(prev => {
      let changed = false;
      const next = {};

      Object.entries(prev).forEach(([clientId, orderIds]) => {
        const keptOrderIds = orderIds.filter(orderId => openCreditOrderIds.has(orderId));
        if (keptOrderIds.length !== orderIds.length) changed = true;
        if (keptOrderIds.length > 0) next[clientId] = keptOrderIds;
      });

      return changed ? next : prev;
    });
  }, [openCreditOrderIds]);

  useEffect(() => {
    if (creditView !== "detail" || !creditDetailClientId) return;
    if (creditDetailClient) return;

    setCreditView("list");
    setCreditDetailClientId(null);
  }, [creditDetailClient, creditDetailClientId, creditView]);

  const toggleCreditOrderSelection = (clientId, orderId) => {
    if (!creditDataReady || !clientId || !openCreditOrderIds.has(orderId)) return;
    setSelectedCreditOrderIds(prev => {
      const current = new Set(prev[clientId] || []);
      if (current.has(orderId)) current.delete(orderId);
      else current.add(orderId);
      return { ...prev, [clientId]: [...current] };
    });
  };

  const toggleAllCreditOrdersForClient = (clientId, invoices) => {
    if (!creditDataReady || !clientId) return;
    const openOrderIds = invoices.filter(canSettleCredit).map(item => item.order_id);
    setSelectedCreditOrderIds(prev => {
      const selected = prev[clientId] || [];
      const allSelected = openOrderIds.length > 0 && openOrderIds.every(orderId => selected.includes(orderId));
      return { ...prev, [clientId]: allSelected ? selected.filter(id => !openOrderIds.includes(id)) : [...new Set([...selected, ...openOrderIds])] };
    });
  };

  const openCreditSettlementModal = ({ client, orderIds, mode }) => {
    if (!creditDataReady) return;
    const requestedIds = new Set(orderIds || []);
    const items = creditRows.filter(item => item.client_id === client?.id && canSettleCredit(item) && requestedIds.has(item.order_id));
    const uniqueOrderIds = items.map(item => item.order_id);
    if (uniqueOrderIds.length === 0) {
      showCreditFeedback("error", "Sin facturas pendientes", "No hay facturas pendientes para cerrar.");
      return;
    }

    setCreditSettlementTarget({
      client,
      orderIds: uniqueOrderIds,
      invoices: items.map(item => item.invoiceNumber),
      items,
      mode,
    });
    setCreditSettlementNotes("");
    setCreditSettlementError("");
  };

  const handleConfirmCreditSettlement = async () => {
    const target = creditSettlementTarget;
    if (!target?.orderIds.length || creditSettlementLock.current) return;
    const actorId = user?.id;

    creditSettlementLock.current = true;
    setCreditSettlementLoading(true);
    setCreditSettlementError("");
    try {
      // Fetch a fresh snapshot directly rather than trusting a concurrent
      // background refresh that may have started before the confirmation.
      const fresh = (await loadQuoteCreditWorkspace(supabase)).map(normalizeCreditRow);
      if (!actorId || quoteUserIdRef.current !== actorId) return;
      const reconciliation = reconcileCreditSettlement(target, fresh);
      if (!reconciliation.unchanged) {
        setCreditSettlementTarget(reconciliation.target);
        setCreditSettlementError("Las facturas seleccionadas cambiaron. Revisa la selección actualizada antes de confirmar nuevamente.");
        await fetchAccountsReceivable();
        return;
      }
      const { data, error } = await supabase.rpc("settle_credit_orders_checked", {
        p_order_ids: target.orderIds,
        p_expected_versions: Object.fromEntries(target.items.map(item => [item.order_id, {
          receivable_updated_at: item.updated_at,
          order_updated_at: item.order?.updated_at,
        }])),
        p_receipt_url: null,
        p_notes: creditSettlementNotes || null,
      });
      if (quoteUserIdRef.current !== actorId) return;
      if (error) throw error;
      const resolvedIds = new Set(data?.resolved_order_ids || []);
      if (Number(data?.resolved_count) !== target.orderIds.length || !target.orderIds.every(id => resolvedIds.has(id))) {
        throw new Error("No se pudo confirmar el resultado de la liquidación. Revisa la cartera actualizada.");
      }
      setSelectedCreditOrderIds(prev => ({ ...prev, [target.client.id]: [] }));
      setCreditSettlementTarget(null);
      setCreditSettlementNotes("");
      await refreshQuoteOrdersSilently();
      if (quoteUserIdRef.current !== actorId) return;
      showCreditFeedback("success", "Crédito saldado", target.orderIds.length === 1 ? "Factura marcada como pagada correctamente." : "Facturas marcadas como pagadas correctamente.");
    } catch (error) {
      if (quoteUserIdRef.current !== actorId) return;
      setCreditSettlementError(toUserMessage(error, "No se pudo confirmar la liquidación. Revisa las facturas antes de volver a intentar.", { context: "quote-credit-settlement" }).message);
      const fresh = await fetchAccountsReceivable();
      if (quoteUserIdRef.current !== actorId) return;
      if (fresh) setCreditSettlementTarget(reconcileCreditSettlement(target, fresh).target);
      await fetchOrdersRef.current(user?.id, true);
    } finally {
      creditSettlementLock.current = false;
      setCreditSettlementLoading(false);
    }
  };

  const openCreditReminderModal = (client, invoices = []) => {
    if (!creditDataReady || creditReminderLoadError) return;
    if (!client?.id) {
      showCreditFeedback("error", "Cliente requerido", "Selecciona un cliente válido para crear el recordatorio.");
      return;
    }

    const openInvoices = invoices.filter(item => isOpenCreditReceivable(item) && item.order_id);
    const serverNow = getCreditReminderServerNow(creditReminderServerClockRef.current) ?? creditReminderNow;
    const reminder = remindersByClient[client.id] || null;
    setCreditReminderTarget({ client, invoices: openInvoices, reminder });
    setCreditReminderForm({
      remind_at: reminder?.remind_at && new Date(reminder.remind_at).getTime() > serverNow ? formatDatetimeLocalParts(getTimeZoneDateParts(new Date(reminder.remind_at))) : getDefaultCreditReminderAt(serverNow),
      note: reminder?.note || "",
      orderIds: [...new Set(openInvoices.map(item => item.order_id).filter(Boolean))],
    });
  };

  const closeCreditReminderModal = () => {
    setCreditReminderTarget(null);
    setCreditReminderForm({ remind_at: "", note: "", orderIds: [] });
  };

  const handleSaveCreditReminder = async () => {
    if (creditReminderSaveLock.current) return;
    if (!user?.id) {
      showCreditFeedback("error", "Sesión no válida", "No se pudo identificar el usuario actual.");
      return;
    }
    if (!creditReminderTarget?.client?.id) {
      showCreditFeedback("error", "Cliente requerido", "Selecciona un cliente para el recordatorio.");
      return;
    }

    if (!(creditReminderTarget.invoices || []).some(isOpenCreditReceivable)) {
      showCreditFeedback("error", "Sin pendientes", "El cliente ya no tiene órdenes a crédito pendientes.");
      return;
    }

    const reminderNote = (creditReminderForm.note || "").trim();
    if (!reminderNote) {
      showCreditFeedback("error", "Nota requerida", "Describe la razón del recordatorio antes de continuar.");
      return;
    }

    const reminderAtValue = (creditReminderForm.remind_at || "").trim();
    if (!reminderAtValue) {
      showCreditFeedback("error", "Fecha requerida", "Selecciona una fecha antes de continuar.");
      return;
    }

    const remindAtMs = zonedDatetimeLocalToUtcMs(reminderAtValue, CREDIT_REMINDER_TIME_ZONE);
    if (!Number.isFinite(remindAtMs)) {
      showCreditFeedback("error", "Fecha inválida", "La fecha del recordatorio no es válida.");
      return;
    }

    creditReminderSaveLock.current = true;
    setCreditReminderSaving(true);
    const serverClock = await syncCreditReminderServerTime().catch(() => null);
    if (quoteUserIdRef.current !== user.id) {
      creditReminderSaveLock.current = false;
      setCreditReminderSaving(false);
      return;
    }
    if (!serverClock) {
      creditReminderSaveLock.current = false;
      setCreditReminderSaving(false);
      showCreditFeedback("error", "Hora no validada", "No se pudo validar la hora del servidor. Intenta nuevamente.");
      return;
    }

    const serverNowMs = getCreditReminderServerNow(serverClock);
    if (serverNowMs !== null && remindAtMs <= serverNowMs) {
      creditReminderSaveLock.current = false;
      setCreditReminderSaving(false);
      showCreditFeedback("error", "Fecha futura requerida", "Selecciona una fecha y hora futura para el recordatorio.");
      return;
    }

    try {
      const reminder = creditReminderTarget.reminder;
      const { error } = await supabase.rpc(reminder ? "update_credit_client_reminder" : "create_credit_client_reminder", {
        ...(reminder ? { p_reminder_id: reminder.id, p_expected_updated_at: reminder.updated_at } : { p_client_id: creditReminderTarget.client.id }),
        p_remind_at: new Date(remindAtMs).toISOString(),
        p_note: reminderNote,
      });

      if (quoteUserIdRef.current !== user.id) return;
      if (error) throw error;

      closeCreditReminderModal();
      await syncCreditReminderServerTime();
      await fetchCreditCustomReminders();
      if (quoteUserIdRef.current !== user.id) return;
      showCreditFeedback("success", reminder ? "Recordatorio actualizado" : "Recordatorio creado", "Recordatorio compartido guardado correctamente.");
    } catch (error) {
      if (quoteUserIdRef.current !== user.id) return;
      const result = await fetchCreditCustomReminders();
      if (quoteUserIdRef.current !== user.id) return;
      const original = creditReminderTarget.reminder;
      const current = result?.reminders?.find(item => item.client_id === creditReminderTarget.client.id && item.visibility_scope === "cashier_shared");
      if (result?.ok && (original?.id !== current?.id || original?.updated_at !== current?.updated_at)) {
        closeCreditReminderModal();
        showCreditFeedback("error", "Revisa el recordatorio", "El recordatorio cambió. Ábrelo nuevamente para revisar su estado antes de editarlo.");
      } else {
        showCreditFeedback("error", "Recordatorio no guardado", toUserMessage(error, "No se pudo guardar el recordatorio. Puedes intentar nuevamente.", { context: "quote-credit-reminder" }).message);
      }
    } finally {
      creditReminderSaveLock.current = false;
      setCreditReminderSaving(false);
    }
  };

  const dismissDueCreditReminders = async (reminders = dueCreditCustomReminders) => {
    const ids = reminders.filter(item => item.id).map(item => `${item.id}:${item.updated_at}`);
    if (ids.length === 0) return;

    setCreditReminderDismissedIds(prev => [...new Set([...prev, ...ids])]);
  };

  const handleAcknowledgeCreditReminder = async (reminder) => {
    if (!reminder?.id || !reminder.updated_at || creditReminderAckLock.current) return;
    const actorId = user?.id;
    if (!actorId || quoteUserIdRef.current !== actorId) return;
    creditReminderAckLock.current = true;
    const reminderId = reminder.id;
    setCreditReminderCompletingId(reminderId);
    try {
      const { data, error } = reminder.visibility_scope === "cashier_shared"
        ? await supabase.rpc("acknowledge_credit_custom_reminder_checked", { p_reminder_id: reminderId, p_expected_updated_at: reminder.updated_at })
        : await supabase.rpc("acknowledge_credit_custom_reminder", { p_reminder_id: reminderId });

      if (quoteUserIdRef.current !== actorId) return;
      if (error) throw error;
      if (data !== true) throw new Error("No se pudo confirmar la atención del recordatorio.");
      setCreditReminderDismissedIds(prev => [...new Set([...prev, `${reminderId}:${reminder.updated_at}`])]);
      await fetchCreditCustomReminders();
      if (quoteUserIdRef.current !== actorId) return;
      showCreditFeedback("success", "Recordatorio atendido", "Recordatorio marcado como atendido.");
    } catch (error) {
      if (quoteUserIdRef.current !== actorId) return;
      showCreditFeedback("error", "Recordatorio no actualizado", toUserMessage(error, "No se pudo marcar el recordatorio.", { context: "quote-credit-reminder" }).message);
      await fetchCreditCustomReminders();
    } finally {
      creditReminderAckLock.current = false;
      setCreditReminderCompletingId(null);
    }
  };

  const handleReviewCreditReminder = async (reminder) => {
    if (!reminder) return;
    await dismissDueCreditReminders([reminder]);
    setActiveTab("credits");
    setCreditStatusFilter("open");
    if (reminder.client_id) {
      setCreditDetailClientId(reminder.client_id);
      setCreditView("detail");
    } else {
      setCreditView("list");
    }
  };

  const filteredOrders = useMemo(() => {
    const query = normalizeText(search);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    const threeDaysAgo = new Date(now);
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    return orders.filter(order => {
      const searchableValues = [
        order.client_name,
        order.description,
        order.invoice_number,
        order.id,
        order.material,
        resolveSellerName(order, sellerDirectory),
      ];

      const orderTypeValue = String(order.order_type || "normal").trim().toLowerCase();
      const matchesType =
        filterType === "all" ||
        (filterType === "911" && (orderTypeValue === "orden 911" || orderTypeValue.includes("911"))) ||
        (filterType === "normal" && orderTypeValue !== "orden 911" && !orderTypeValue.includes("911"));

      const matchesSearch = !query || searchableValues.some(value => normalizeText(value).includes(query));
      const matchesStatus = filterStatus === "all" || isOrderStatus(order.status, filterStatus);
      const matchesPayment = filterPayment === "all" || order.payment_status === filterPayment;
      const matchesClient = orderMatchesClientFilter(order, filterClient);
      const sellerId = resolveSellerId(order);
      const matchesSeller = filterSeller === "all" || sellerId === filterSeller;
      const matchesOverdue = filterOverdue === "all" || isOrderOverdue(order);
      const matchesArchive =
        filterArchive === "all" ||
        (filterArchive === "active" && !order.is_archived_quote) ||
        (filterArchive === "archived" && order.is_archived_quote) ||
        (filterArchive === "cancelled" && isOrderStatus(order.status, ORDER_STATUS.CANCELLED)) ||
        (filterArchive === "returned" && isReturnedOrder(order));

      const createdAt = new Date(order.created_at);
      const matchesDate =
        filterDate === "all" ||
        (filterDate === "today" && createdAt >= startOfToday) ||
        (filterDate === "yesterday" && createdAt >= startOfYesterday && createdAt < startOfToday) ||
        (filterDate === "3days" && createdAt >= threeDaysAgo) ||
        (filterDate === "7days" && createdAt >= sevenDaysAgo) ||
        (filterDate === "month" && createdAt >= startOfMonth);

      return matchesType && matchesSearch && matchesStatus && matchesPayment && matchesClient && matchesSeller && matchesArchive && matchesDate && matchesOverdue;
    });
  }, [orders, search, filterType, filterStatus, filterPayment, filterClient, filterSeller, filterOverdue, filterArchive, filterDate, sellerDirectory]);

  const cardPage = useMemo(
    () => getOrderCardPage(filteredOrders, page, cardGridColumns),
    [filteredOrders, page, cardGridColumns],
  );
  const tableTotalPages = Math.ceil(filteredOrders.length / PER_PAGE) || 1;
  const totalPages = viewMode === "cards" ? cardPage.totalPages : tableTotalPages;
  const safePage = viewMode === "cards" ? cardPage.page : Math.min(page, totalPages);
  const paginatedOrders = viewMode === "cards"
    ? cardPage.pageItems
    : filteredOrders.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  useEffect(() => { setPage(1); }, [filteredOrders.length]);
  useEffect(() => { setPage(1); }, [viewMode]);

  useEffect(() => {
    if (viewMode !== "cards") return undefined;
    const grid = cardGridRef.current;
    if (!grid) return undefined;

    const updateColumnCount = () => {
      const nextColumns = countDesignerGridColumns(window.getComputedStyle(grid).gridTemplateColumns);
      if (nextColumns > 0) setCardGridColumns(nextColumns);
    };
    updateColumnCount();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateColumnCount);
      return () => window.removeEventListener("resize", updateColumnCount);
    }
    const observer = new ResizeObserver(updateColumnCount);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [viewMode, loading, ordersLoadError, filteredOrders.length, paginatedOrders.length]);

  useEffect(() => {
    if (cardGridColumns === previousCardGridColumnsRef.current) return;
    previousCardGridColumnsRef.current = cardGridColumns;
    setPage((currentPage) => {
      const nextPageCount = getOrderCardPage(filteredOrders, currentPage, cardGridColumns).totalPages;
      return Math.min(currentPage, nextPageCount);
    });
  }, [cardGridColumns, filteredOrders]);

  const currentPaidOrderIds = useMemo(
    () => orders.filter(order => order.payment_status === PAYMENT_STATUS.PAID).map(order => order.id).filter(Boolean),
    [orders],
  );
  const currentPaidOrderIdsKey = currentPaidOrderIds.join(",");

  useEffect(() => {
    let active = true;
    const currentPaidIds = currentPaidOrderIdsKey ? currentPaidOrderIdsKey.split(",") : [];
    if (!user?.id || currentPaidIds.length === 0) {
      setPaidTodayOrderIds([]);
      setPaidTodayLoading(false);
      setPaidTodayError(false);
      return () => { active = false; };
    }

    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
    if (!paidTodayInitializedRef.current) setPaidTodayLoading(true);
    supabase
      .from("order_events")
      .select("order_id")
      .in("order_id", currentPaidIds)
      .in("event_type", ["payment_confirmed", "semi_admin_payment_updated", "payment_corrected", "credit_resolved"])
      .neq("old_payment_status", PAYMENT_STATUS.PAID)
      .eq("new_payment_status", PAYMENT_STATUS.PAID)
      .gte("created_at", dayStart)
      .lt("created_at", dayEnd)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setPaidTodayError(true);
          return;
        }
        paidTodayInitializedRef.current = true;
        setPaidTodayError(false);
        setPaidTodayOrderIds([...new Set((data || []).map(event => event.order_id).filter(Boolean))]);
      })
      .catch(() => {
        if (!active) return;
        setPaidTodayError(true);
      })
      .finally(() => { if (active) setPaidTodayLoading(false); });

    return () => { active = false; };
  }, [currentPaidOrderIdsKey, paidTodayRevision, user?.id]);

  const activeOrders = useMemo(() => orders.filter(o => !o.is_archived_quote), [orders]);
  const archivedOrders = useMemo(() => orders.filter(o => o.is_archived_quote), [orders]);
  const cancelledOrders = useMemo(() => orders.filter(o => isOrderStatus(o.status, ORDER_STATUS.CANCELLED)), [orders]);
  const returnedOrders = useMemo(() => orders.filter(o => isReturnedOrder(o)), [orders]);
  const initialOrdersPending = loading && !ordersInitializedRef.current;
  const initialOrdersFailed = Boolean(ordersLoadError && !ordersInitializedRef.current);

  const metrics = [
    { label: "Órdenes asignadas", value: initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-metric" /> : initialOrdersFailed ? "—" : orders.length, icon: <Icons.Orders />, accentIdx: 0, sub: "Activas en caja", subColor: "#1E40AF" },
    { label: "Pendientes de pago", value: initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-metric" /> : initialOrdersFailed ? "—" : orders.filter(order => order.payment_status !== "pagado" && !order.is_archived_quote).length, icon: <Icons.Money />, accentIdx: 1, sub: "Requieren seguimiento" },
    { label: "Crédito pendiente", value: accountsReceivableLoading ? "..." : creditPendingInvoicesCount, icon: <Icons.Receipt />, accentIdx: 3, sub: "Por cobrar" },
    { label: "Pagadas hoy", value: initialOrdersPending || paidTodayLoading ? <QuoteSkeletonLine className="pq-skeleton-metric" /> : initialOrdersFailed || paidTodayError ? "—" : paidTodayOrderIds.length, icon: <Icons.Check />, accentIdx: 4, sub: "Pagos confirmados" },
  ];

  return (
    <div className="pq-root">
      <main className="pq-main">
        <header className="pq-header">
          <div className="pq-header-left">
            <img src={Logo} alt="Logo NeonPrint" className="pq-header-logo" />
            <div className="pq-header-brand-copy">
              <h1 className="pq-header-title">{activeTab === "credits" ? "Créditos" : "Caja"} — {profile?.name || "Caja"}</h1>
              <div className="pq-page-date">
                {new Date().toLocaleDateString("es-DO", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
              </div>
            </div>
          </div>

          <div className="pq-header-actions">
            <button
              className={`pq-header-nav-btn${activeTab === "orders" ? " is-active" : ""}`}
              type="button"
              onClick={() => setActiveTab("orders")}
              aria-current={activeTab === "orders" ? "page" : undefined}
            >
              <Icons.Orders /> Mis órdenes
            </button>
            <button
              className={`pq-header-client-btn pq-header-credit-btn${activeTab === "credits" ? " is-active" : ""}`}
              type="button"
              onClick={() => setActiveTab("credits")}
              aria-current={activeTab === "credits" ? "page" : undefined}
            >
              <Icons.Receipt /> Créditos
            </button>
            <button className="pq-icon-btn" onClick={refreshQuoteOrdersSilently} title="Recargar" aria-label="Recargar">
              <Icons.Refresh />
            </button>
            <NotificationCenter
              notifications={notif.notifications}
              unreadCount={notif.unreadCount}
              toasts={notif.toasts}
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
              onOpenOrder={handleViewOrder}
            />
            <button className="pq-logout-btn" type="button" onClick={handleLogout} aria-label="Cerrar sesión" title="Cerrar sesión">
              <Icons.Logout />
            </button>
          </div>
        </header>

        {ordersLoadError && (
          <div className="pq-inline-error" role="alert">
            <span>No se pudieron cargar las órdenes de Caja. Vuelve a intentarlo.</span>
            <button
              type="button"
              className="pq-btn pq-btn-secondary"
              onClick={() => fetchOrdersRef.current(user?.id)}
              disabled={loading || !user?.id}
            >
              {loading ? "Reintentando..." : "Reintentar"}
            </button>
          </div>
        )}

        {activeTab === "credits" && (
          <section className="pq-section pd-dashboard-orders pq-credit-section">
            <div className="pd-metrics pq-metrics-grid pq-credit-metrics-grid" aria-label="Resumen de créditos" aria-busy={accountsReceivableLoading}>
              <MetricCard icon={<Icons.User />} label="Clientes con pendientes" value={creditDataReady ? creditPendingClientCount : "—"} accentIdx={0} sub="Por cobrar" />
              <MetricCard icon={<Icons.Receipt />} label="Facturas pendientes" value={creditDataReady ? creditPendingInvoicesCount : "—"} accentIdx={1} sub="Por saldar" />
              <MetricCard icon={<Icons.Check />} label="Facturas saldadas" value={creditDataReady ? creditRows.filter(item => item.status === "resolved").length : "—"} accentIdx={2} sub="Historial" />
            </div>
            {accountsReceivableError && <div className="pq-credit-pending-banner" role="alert"><span>{accountsReceivableError}</span><button className="pq-btn pq-btn-secondary" onClick={refreshQuoteOrdersSilently}>Reintentar</button></div>}
            {creditReminderLoadError && <div className="pq-credit-pending-banner" role="alert"><span>{creditReminderLoadError}</span><button className="pq-btn pq-btn-secondary" onClick={refreshQuoteOrdersSilently}>Reintentar</button></div>}
            <div className="pp-filters pq-designer-filters pq-credit-filters">
              <div className="pd-search-row">
                <label className="pp-filter-control pp-filter-search">
                  <Icons.Search /><input className="pq-credit-search-input" type="search" placeholder="Buscar por cliente, factura u orden..." aria-label="Buscar créditos" value={creditSearch} onChange={event => setCreditSearch(event.target.value)} />
                  {creditSearch && <button type="button" onClick={() => setCreditSearch("")} aria-label="Limpiar búsqueda"><Icons.X /></button>}
                </label>
                <span className="pp-filters-count" aria-live="polite">{creditClientGroups.length} cliente{creditClientGroups.length !== 1 ? "s" : ""}</span>
              </div>
              <CreditStatusTabs value={creditStatusFilter} onChange={setCreditStatusFilter} label="Clientes por estado de crédito" counts={creditDataReady ? creditClientTabCounts : undefined} />
            </div>
            <div className={`pq-workbench-panel pq-credit-workbench${creditDisplayMode === "cards" ? " is-card-view" : ""}`}>
              <div className="pq-workbench-heading pq-credit-panel-head">
                <div><span className="pq-workbench-kicker">Órdenes a crédito</span><h3>Clientes</h3></div>
                <CreditViewToggle mode={creditDisplayMode} onChange={setCreditDisplayMode} />
              </div>
              <div className="pq-workbench-body">
                {accountsReceivableLoading && creditClientGroups.length === 0 ? (
                  <div className="ps-cards-grid pq-credit-cards-grid" aria-busy="true"><span className="pq-sr-only" role="status">Cargando créditos...</span>{Array.from({length: 3}, (_, index) => <article key={index} className="ps-order-card pq-credit-card-skeleton" aria-hidden="true"><QuoteSkeletonLine /><QuoteSkeletonLine /><QuoteSkeletonLine /><QuoteSkeletonLine /></article>)}</div>
                ) : creditClientGroups.length === 0 ? (
                  <div className="ps-table-wrap pq-credit-empty" role="status">{accountsReceivableError ? "No se pudo cargar la cartera. Reintenta para consultar los créditos." : "No hay créditos que coincidan con los filtros."}</div>
                ) : (
                  <CreditClientResults groups={paginatedCreditGroups} mode={creditDisplayMode} reminders={remindersByClient} ready={creditDataReady} reminderError={creditReminderLoadError}
                    onOpen={clientId => { setCreditDetailClientId(clientId); setCreditView("detail"); }} onCreateReminder={openCreditReminderModal} onSettle={openCreditSettlementModal} />
                )}
                {creditListTotalPages > 1 && <div className="acm-pagination-footer"><Pagination currentPage={safeCreditListPage} totalPages={creditListTotalPages} onPageChange={setCreditListPage} /></div>}
              </div>
            </div>
          </section>
        )}

        {activeTab === "credits" && creditView === "detail" && creditDetailClient && (
          <CreditClientDetailView
            group={creditDetailClient}
            initialFilter={creditStatusFilter === "clear" ? "history" : creditStatusFilter === "all" ? "all" : "open"}
            covered={Boolean(selectedOrder || paymentModalOrder || creditSettlementTarget || creditReminderTarget || creditContextRow)}
            selectedCreditOrderIds={selectedCreditOrderIds}
            onToggleSelection={toggleCreditOrderSelection}
            onToggleAll={toggleAllCreditOrdersForClient}
            onSettle={openCreditSettlementModal}
            onCreateReminder={openCreditReminderModal}
            onViewOrder={(item) => {
              const fullOrder = orders.find(order => order.id === item.order_id && order.quote_id === user?.id);
              if (item.order?.quote_id === user?.id && fullOrder) void handleViewOrder(fullOrder);
              else setCreditContextOrderId(item.order_id);
            }}
            onBack={() => { setCreditView("list"); setCreditDetailClientId(null); }}
            ready={creditDataReady}
            error={accountsReceivableError}
            onRetry={refreshQuoteOrdersSilently}
            reminder={remindersByClient[creditDetailClientId]}
            actorNames={creditActorNames}
            onAcknowledgeReminder={handleAcknowledgeCreditReminder}
            reminderCompletingId={creditReminderCompletingId}
            reminderError={creditReminderLoadError}
            onClearSelection={(clientId) => setSelectedCreditOrderIds(prev => ({ ...prev, [clientId]: [] }))}
          />
        )}

        {activeTab === "orders" && (
          <section className="pq-section pd-dashboard-orders">
            <div className="pd-metrics pq-metrics-grid" aria-busy={initialOrdersPending}>
              {initialOrdersPending && <span className="pq-sr-only" role="status" aria-live="polite">Cargando métricas de órdenes...</span>}
              {metrics.map(metric => <MetricCard key={metric.label} {...metric} />)}
            </div>

            <div className="pp-filters pq-designer-filters">
              <div className="pd-search-row">
                <label className="pp-filter-control pp-filter-search">
                  <Icons.Search />
                  <input
                    type="search"
                    placeholder="Buscar por cliente, factura, vendedor o descripción..."
                    value={search}
                    onChange={event => { setSearch(event.target.value); setPage(1); }}
                  />
                  {search && <button type="button" onClick={() => { setSearch(""); setPage(1); }} aria-label="Limpiar búsqueda"><Icons.X /></button>}
                </label>
                <span className="pp-filters-count"><Icons.Clipboard aria-hidden="true" /> {initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-counter" /> : initialOrdersFailed ? "—" : `${filteredOrders.length} resultado${filteredOrders.length !== 1 ? "s" : ""}`}</span>
                {(search || filterType !== "all" || filterStatus !== "all" || filterPayment !== "all" || filterDate !== "all" || filterClient !== "all" || filterSeller !== "all" || filterOverdue !== "all" || filterArchive !== "all") && (
                  <button type="button" className="pd-clear-filters" onClick={() => {
                    setSearch(""); setFilterType("all"); setFilterStatus("all"); setFilterPayment("all"); setFilterDate("all");
                    setFilterClient("all"); setFilterSeller("all"); setFilterOverdue("all"); setFilterArchive("all"); setPage(1);
                  }}>Limpiar filtros</button>
                )}
              </div>
              <div className="pq-order-filter-groups pp-workbench-tabs" role="group" aria-label="Filtros de órdenes">
                <button type="button" className={filterArchive === "all" ? "active" : ""} onClick={() => { setFilterArchive("all"); setPage(1); }} aria-pressed={filterArchive === "all"}><Icons.Clipboard /><span>Todas</span><strong>{initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-counter" /> : initialOrdersFailed ? "—" : orders.length}</strong></button>
                <button type="button" className={filterArchive === "active" ? "active" : ""} onClick={() => { setFilterArchive("active"); setPage(1); }} aria-pressed={filterArchive === "active"}><Icons.Package /><span>Activas</span><strong>{initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-counter" /> : initialOrdersFailed ? "—" : activeOrders.length}</strong></button>
                <button type="button" className={filterArchive === "archived" ? "active" : ""} onClick={() => { setFilterArchive("archived"); setPage(1); }} aria-pressed={filterArchive === "archived"}><Icons.Archive /><span>Archivadas</span><strong>{initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-counter" /> : initialOrdersFailed ? "—" : archivedOrders.length}</strong></button>
                <button type="button" className={filterArchive === "cancelled" ? "active" : ""} onClick={() => { setFilterArchive("cancelled"); setPage(1); }} aria-pressed={filterArchive === "cancelled"}><Icons.Trash /><span>Canceladas</span><strong>{initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-counter" /> : initialOrdersFailed ? "—" : cancelledOrders.length}</strong></button>
                <button type="button" className={filterArchive === "returned" ? "active" : ""} onClick={() => { setFilterArchive("returned"); setPage(1); }} aria-pressed={filterArchive === "returned"}><Icons.ArrowLeft /><span>Devueltas</span><strong>{initialOrdersPending ? <QuoteSkeletonLine className="pq-skeleton-counter" /> : initialOrdersFailed ? "—" : returnedOrders.length}</strong></button>
                <DesignerOrderTypeFilter value={filterType} onChange={value => { setFilterType(value); setPage(1); }} viewportBounded />
                <DesignerQuickFilter prefix="Estado" heading="Estado de la orden" icon={Icons.Clipboard} options={[{ value: "all", label: "Todos los estados", triggerLabel: "Todos" }, ...STATUS_OPTIONS.map(status => ({ value: status, label: getOrderStatusConfig(status).label }))]} value={filterStatus} onChange={value => { setFilterStatus(value); setPage(1); }} viewportBounded />
                <DesignerQuickFilter prefix="Pago" heading="Estado del pago" icon={Icons.Money} options={[{ value: "all", label: "Todos los estados", triggerLabel: "Todos" }, ...Object.entries(PAYMENT_COLORS).map(([value, config]) => ({ value, label: config.label }))]} value={filterPayment} onChange={value => { setFilterPayment(value); setPage(1); }} viewportBounded />
                <DesignerQuickFilter prefix="Fecha" heading="Filtrar por fecha" icon={Icons.Calendar} options={[{ value: "all", label: "Todas las fechas", triggerLabel: "Todas" }, { value: "today", label: "Hoy" }, { value: "yesterday", label: "Ayer" }, { value: "3days", label: "Últimos 3 días" }, { value: "7days", label: "Últimos 7 días" }, { value: "month", label: "Este mes" }]} value={filterDate} onChange={value => { setFilterDate(value); setPage(1); }} viewportBounded />
                <DesignerQuickFilter prefix="Cliente" heading="Filtrar por cliente" icon={Icons.Users} options={[{ value: "all", label: "Todos los clientes", triggerLabel: "Todos" }, { value: NO_CLIENT_FILTER_VALUE, label: "Sin cliente registrado" }, ...clients.map(client => ({ value: client.id, label: client.name }))]} value={filterClient} onChange={value => { setFilterClient(value); setPage(1); }} scrollable viewportBounded />
                <DesignerQuickFilter prefix="Vendedor" heading="Filtrar por vendedor" icon={Icons.Users} options={[{ value: "all", label: "Todos los vendedores", triggerLabel: "Todos" }, ...Object.entries(sellerDirectory).map(([sellerId, sellerName]) => ({ value: sellerId, label: sellerName || "Vendedor" }))]} value={filterSeller} onChange={value => { setFilterSeller(value); setPage(1); }} scrollable viewportBounded />
                <DesignerQuickFilter prefix="Entrega" heading="Fecha de entrega" icon={Icons.AlertCircle} options={[{ value: "all", label: "Todas las fechas", triggerLabel: "Todas" }, { value: "overdue", label: "Atrasadas" }]} value={filterOverdue} onChange={value => { setFilterOverdue(value); setPage(1); }} viewportBounded />
              </div>
            </div>

            <div className={`pq-workbench-panel${viewMode === "cards" ? " is-card-view" : ""}`}>
              <div className="pq-workbench-heading">
                <div>
                  <span className="pq-workbench-kicker">Bandeja de trabajo</span>
                  <h3>{filterArchive === "all" ? "Todas las órdenes" : filterArchive === "archived" ? "Órdenes archivadas" : filterArchive === "cancelled" ? "Órdenes canceladas" : filterArchive === "returned" ? "Órdenes devueltas" : "Órdenes activas"}</h3>
                </div>
                <div className="pq-workbench-tools">
                  <div className="pq-workbench-view-toggle" aria-label="Modo de vista">
                    <button
                      type="button"
                      onClick={() => setViewMode("table")}
                      className={viewMode === "table" ? "active" : ""}
                      title="Vista de tabla"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("cards")}
                      className={viewMode === "cards" ? "active" : ""}
                      title="Vista de tarjetas"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                    </button>
                  </div>
                </div>
              </div>

              <div className="pq-workbench-body">
              {viewMode === "table" ? (
                <div className="pq-workbench-list ps-table-wrap" aria-busy={initialOrdersPending}>
                  <table className="ps-table">
                    <thead>
                      <tr>
                        <th>Cliente</th>
                        <th>Tipo</th>
                        <th>Estado</th>
                        <th>Pago</th>
                        <th>Fecha</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {initialOrdersPending ? (
                        <QuoteOrderTableSkeleton rows={PER_PAGE} columns={6} />
                      ) : initialOrdersFailed ? (
                        <tr><td colSpan={6} className="ps-table-empty">No se pudieron cargar las órdenes de Caja.</td></tr>
                      ) : filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="ps-table-empty">
                            <div className="acm-empty-state">
                              <Icons.Search aria-hidden="true" />
                              <strong>No hay órdenes que coincidan con los filtros.</strong>
                            </div>
                          </td>
                        </tr>
                      ) : paginatedOrders.map(order => (
                        <tr
                          key={order.id}
                          className="row-hover ps-order-row"
                          tabIndex={0}
                          onClick={() => handleViewOrder(order)}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return;
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              handleViewOrder(order);
                            }
                          }}
                        >
                          <td className="td-pad td-name">
                            <div className="ps-client-cell">
                              <span className="acm-avatar acm-avatar-small">{getInitials(order.client_name)}</span>
                              <span className="ps-client-cell-main">
                                <strong title={order.client_name || "Sin cliente"}>{order.client_name || "Sin cliente"}</strong>
                                <span className="ps-client-cell-badges">
                                  <OrderReviewBadge review={pendingOrderReviews[order.id]} />
                                  {isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE) && order.production_authorized_at && <span className="acm-badge success" title="Autorizada para enviar a Producción">Lista para enviar</span>}
                                  {pendingNewAssignments[order.id] && <NewOrderBadge compact />}
                                  {orderReturns.acknowledgementByOrder[order.id] && <ReturnedToCashierBadge compact />}
                                  {isReturnedOrder(order) && <ReturnedBadge compact />}
                                </span>
                              </span>
                            </div>
                          </td>
                          <td className="td-pad">
                            {String(order.order_type || "normal").trim().toLowerCase() === "orden 911" || String(order.order_type || "normal").trim().toLowerCase().includes("911") ? (
                              <span className="pq-order-type-badge pq-order-type-badge--alert">911</span>
                            ) : (
                              <span className="pq-order-type-badge pq-order-type-badge--normal">Normal</span>
                            )}
                          </td>
                          <td className="td-pad"><StatusBadge status={order.status} className="pq-badge" /></td>
                          <td className="td-pad"><PaymentBadge status={order.payment_status} labelOverride={CASHIER_PAYMENT_LABEL_OVERRIDES[order.payment_status]} className="pq-badge" /></td>
                          <td className="td-pad td-date">{new Date(order.created_at).toLocaleDateString("es-DO", { day: "2-digit", month: "long", year: "numeric" })}</td>
                          <td className="td-pad td-actions" data-row-action>
                            <div className="table-actions" data-row-action>
                              <button className="table-action-btn view" onClick={event => { event.stopPropagation(); handleViewOrder(order); }} title="Ver detalles">
                                <Icons.Eye />
                              </button>
                              {((!order.production_authorized_at && !order.production_authorized_by) || canResolveProductionPartialPayment(order, user?.id, profile)) && (
                                <button className="table-action-btn view" onClick={event => { event.stopPropagation(); handleOpenPayment(order); }} title="Gestionar pago" aria-label="Gestionar pago">
                                  <Icons.Receipt />
                                </button>
                              )}
                              {canArchiveQuoteOrder(order, user?.id) && (
                                <button className="table-action-btn archive" onClick={event => { event.stopPropagation(); setArchivingOrder(order); }} title="Archivar orden">
                                  <Icons.Archive />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : initialOrdersPending ? <QuoteOrderCardsSkeleton /> : initialOrdersFailed ? (
                <div className="ps-cards-empty">No se pudieron cargar las órdenes de Caja.</div>
              ) : (
                <div className="ps-cards-grid" ref={cardGridRef}>
                  {filteredOrders.length === 0 ? (
                    <div className="ps-cards-empty">
                      <div className="acm-empty-state">
                        <Icons.Search aria-hidden="true" />
                        <strong>No hay órdenes que coincidan con los filtros.</strong>
                      </div>
                    </div>
                  ) : paginatedOrders.map(order => {
                    const isUrgent = String(order.order_type || "").toLowerCase().includes("911");
                    const isPaid = isPaymentPaid(order.payment_status);
                    const assetRole = order.order_design_type === "EXTERNAL_DESING" ? "client_source" : "internal_deliverable";
                    const authorizationFiles = getProductionFiles(order).filter(file => file.design_asset_role === assetRole);
                    const productionFilesReady = authorizationFiles.length > 0 && authorizationFiles.every(file => (
                      Boolean(file.production_area_code)
                    ));
                    const productionFilesBlocker = authorizationFiles.length === 0
                      ? "Agrega al menos un archivo de producción para autorizar."
                      : "Completa el área de producción de cada archivo para autorizar.";
                    const canAuthorizeFromCard = isPaid
                      && isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
                      && !order.production_authorized_at && !order.production_authorized_by
                      && !order.is_archived && !order.is_archived_admin && !order.is_archived_designer
                      && !order.is_archived_quote && !order.is_archived_production && !order.is_archived_delivery
                      && order.operational_status !== "blocked";
                    return (
                      <article key={order.id} className="ps-order-card" onClick={() => handleViewOrder(order)} data-order-type={isUrgent ? "911" : "normal"}>
                        <div className="ps-order-card-header">
                          <div className="ps-order-card-title-row">
                            <div className="ps-order-card-header-item ps-order-card-client-item"><Icons.User className="ps-order-card-icon" aria-hidden="true" /><strong className="ps-order-card-client-name" title={order.client_name || "Sin cliente"}>{order.client_name || "Sin cliente"}</strong></div>
                            <div className="ps-order-card-header-item ps-order-card-status-item"><StatusBadge status={order.status} className="acm-badge" bordered /></div>
                          </div>
                          <div className="ps-order-card-id-row">
                            <div className="ps-order-card-id-main"><Icons.Hash className="ps-order-card-icon" aria-hidden="true" /><strong className="ps-order-card-id">Orden #{order.id?.slice(0, 8).toUpperCase()}</strong></div>
                            <span className="ps-order-card-header-badges">
                              <OrderReviewBadge review={pendingOrderReviews[order.id]} />
                              {isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE) && order.production_authorized_at && <span className="acm-badge success" title="Autorizada para enviar a Producción">Lista para enviar</span>}
                              {pendingNewAssignments[order.id] && <NewOrderBadge compact />}
                              {orderReturns.acknowledgementByOrder[order.id] && <ReturnedToCashierBadge compact />}
                              {isReturnedOrder(order) && <ReturnedBadge compact />}
                            </span>
                          </div>
                        </div>
                        <div className="ps-order-card-fields">
                          <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Users className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">{getOrderOriginLabel(order)}</span></span><strong className="ps-order-card-value ps-order-card-seller-value" title={resolveSellerName(order, sellerDirectory)}>{resolveSellerName(order, sellerDirectory)}</strong></div></div>
                          <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Package className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">Tipo</span></span>{isUrgent ? <span className="acm-badge danger">911</span> : <span className="acm-badge neutral">Normal</span>}</div></div>
                          <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Receipt className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">Pago</span></span><PaymentBadge status={order.payment_status} labelOverride={CASHIER_PAYMENT_LABEL_OVERRIDES[order.payment_status]} className="acm-badge" bordered showDot={false} /></div></div>
                          <div className="ps-order-card-field"><div className="ps-order-card-field-content"><span className="ps-order-card-field-heading"><Icons.Calendar className="ps-order-card-icon" aria-hidden="true" /><span className="ps-order-card-field-label">Fecha</span></span><span className="ps-order-card-value ps-order-card-date-value">{new Date(order.created_at).toLocaleDateString("es-DO", { day: "2-digit", month: "2-digit", year: "numeric" })}</span></div></div>
                        </div>
                        <div className="ps-order-card-actions">
                          <button className="card-action-btn view-text" onClick={event => { event.stopPropagation(); handleViewOrder(order); }} title="Ver orden" aria-label="Ver orden">Ver orden<Icons.Eye aria-hidden="true" /></button>
                          <div className="ps-order-card-action-buttons">
                            {((!order.production_authorized_at && !order.production_authorized_by) || canResolveProductionPartialPayment(order, user?.id, profile)) && <button className="card-action-btn view" onClick={event => { event.stopPropagation(); handleOpenPayment(order); }} title="Gestionar pago" aria-label="Gestionar pago"><Icons.Receipt /></button>}
                            {canAuthorizeFromCard && <button className="card-action-btn view" onClick={event => { event.stopPropagation(); handleAuthorizeProduction(order); }} title={productionFilesReady ? "Autorizar para Producción" : productionFilesBlocker} aria-label="Autorizar para Producción" disabled={!productionFilesReady || productionAuthorizationSaving}><Icons.Send aria-hidden="true" /></button>}
                            {canArchiveQuoteOrder(order, user?.id) && <button className="card-action-btn archive" onClick={event => { event.stopPropagation(); setArchivingOrder(order); }} title="Archivar orden" aria-label="Archivar orden"><Icons.Archived /></button>}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {!initialOrdersPending && !initialOrdersFailed && (viewMode === "cards"
                ? <div className="pd-card-pagination pq-order-cards-pagination"><Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} /></div>
                : <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} />)}
            </div>
              </div>
          </section>
        )}

      </main>

      <QuoteOrderDetailModal
        open={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        order={selectedOrder}
        remoteOrderMissing={Boolean(selectedOrder && ordersInitializedRef.current && !orders.some(order => order.id === selectedOrder.id))}
        onOpenPayment={handleOpenPayment}
        canCorrectPayment={Boolean(selectedOrder && canCorrectPaidPayment(selectedOrder, user?.id, profile))}
        canResolveProductionPartialPaymentEligible={Boolean(selectedOrder && canResolveProductionPartialPayment(selectedOrder, user?.id, profile))}
        onAuthorizeProduction={handleAuthorizeProduction}
        authorizingProduction={productionAuthorizationSaving}
        sellerDirectory={sellerDirectory}
        onOpenReturnModal={setReturningOrder}
        pendingReview={selectedOrderReview}
        onAcknowledgeReview={selectedOrderReview ? () => orderReviews.acknowledgeOrder(selectedOrder.id) : undefined}
        reviewAcknowledging={orderReviews.acknowledgingOrderId === selectedOrder?.id}
        reviewError={orderReviews.acknowledgeError}
        returnAcknowledgement={selectedOrder ? orderReturns.acknowledgementByOrder[selectedOrder.id] : null}
        returnHistory={selectedOrder ? orderReturns.historyByOrder[selectedOrder.id] || [] : []}
        onAcknowledgeReturn={handleAcknowledgeReturn}
        returnAcknowledging={false}
      />

      <PaymentFormModal
        open={!!paymentModalOrder}
        order={paymentModalOrder}
        showReceipt={false}
        loading={paymentSaving}
        onClose={() => { setPaymentModalOrderRemoteMissing(false); setPaymentModalOrder(null); }}
        onConfirm={handleConfirmPaymentFromModal}
        onAssignInvoiceCode={(invoiceNumber, order) => handleAssignInvoiceCode(order, invoiceNumber)}
        remoteOrderMissing={paymentModalOrderRemoteMissing || Boolean(paymentModalOrder && ordersInitializedRef.current && !orders.some(order => order.id === paymentModalOrder.id))}
        canAssignInvoiceCode={Boolean(paymentModalOrder && isQuoteEditable(paymentModalOrder) && paymentModalOrder.invoice_assignment_mode === "cashier")}
        canManagePayment={Boolean(paymentModalOrder && (isQuoteEditable(paymentModalOrder) || canCorrectPaidPayment(paymentModalOrder, user?.id, profile) || canResolveProductionPartialPayment(paymentModalOrder, user?.id, profile)))}
        correctionMode={Boolean(paymentModalOrder && canCorrectPaidPayment(paymentModalOrder, user?.id, profile))}
        productionPartialResolutionMode={Boolean(paymentModalOrder && canResolveProductionPartialPayment(paymentModalOrder, user?.id, profile))}
        hasVerifiedPaymentReceipt={hasVerifiedPaymentReceipt(paymentModalOrder)}
        nested={Boolean(selectedOrder && paymentModalOrder?.id === selectedOrder.id)}
      />

      <ArchiveOrderModal
        open={!!archivingOrder}
        onClose={() => setArchivingOrder(null)}
        onConfirm={handleConfirmArchive}
        order={archivingOrder}
        loading={archiveLoading}
      />

      <ReturnToDesignerModal
        open={!!returningOrder}
        onClose={() => setReturningOrder(null)}
        onConfirm={handleConfirmReturn}
        order={returningOrder}
        loading={returnLoading}
      />


      <RegisteredClientLinkModal
        open={!!clientLinkOrder}
        order={clientLinkOrder}
        clients={clients}
        clientsLoading={clientsLoading}
        selectedClient={clientLinkSelection}
        onSelectClient={setClientLinkSelection}
        onSearchClient={handleClientSearch}
        onClose={() => {
          setClientLinkOrder(null);
          setClientLinkSelection(null);
        }}
        onConfirm={handleConfirmClientLink}
        loading={clientLinkLoading}
      />

      <SettleCreditModal
        open={!!creditSettlementTarget}
        onClose={() => {
          if (creditSettlementLock.current) return;
          setCreditSettlementTarget(null);
          setCreditSettlementNotes("");
          setCreditSettlementError("");
        }}
        onConfirm={handleConfirmCreditSettlement}
        clientName={creditSettlementTarget?.client?.name}
        invoiceCount={creditSettlementTarget?.orderIds?.length || 0}
        invoices={creditSettlementTarget?.invoices || []}
        loading={creditSettlementLoading}
        notes={creditSettlementNotes}
        onNotesChange={setCreditSettlementNotes}
        error={creditSettlementError}
      />

      <Modal open={Boolean(creditContextRow)} title="Detalle financiero" hideStripe closeOnEscape closeOnBackdrop onClose={() => setCreditContextOrderId(null)}>
        {creditContextRow && <div className="pq-credit-context">
          <div className="pq-credit-context-client">
            <span className="pq-credit-context-client-icon"><Icons.User aria-hidden="true" /></span>
            <div><span>Nombre del cliente:</span><strong>{creditContextRow.clientName || "Cliente sin nombre"}</strong></div>
          </div>
          <section className="pq-credit-context-section" aria-label="Datos de factura">
            <h3>Datos de factura</h3>
            <dl className="pq-credit-context-grid">
              <div><dt><Icons.Receipt aria-hidden="true" />Factura</dt><dd><span className="pq-badge pq-credit-info-badge">{creditContextRow.invoiceNumber || "---"}</span></dd></div>
              <div><dt><Icons.Hash aria-hidden="true" />ID de orden</dt><dd><span className="pq-badge pq-credit-neutral-badge">#{creditContextRow.order_id?.slice(0, 8).toUpperCase() || "---"}</span></dd></div>
              <div><dt><Icons.Calendar aria-hidden="true" />Emisión</dt><dd><span className="pq-badge pq-credit-neutral-badge">{formatCreditDate(creditContextRow.creditIssuedAt)}</span></dd></div>
            </dl>
          </section>
          <section className="pq-credit-context-section" aria-label="Estados">
            <h3>Estados</h3>
            <dl className="pq-credit-context-grid">
              <div><dt><Icons.CheckCircle aria-hidden="true" />Estado de crédito</dt><dd><span className="pq-badge" style={getCreditReceivableStatusStyle(creditContextRow.status)}>{getCreditReceivableStatusLabel(creditContextRow.status)}</span></dd></div>
              <div><dt><Icons.Money aria-hidden="true" />Estado de pago</dt><dd>{Object.hasOwn(PAYMENT_COLORS, normalizePaymentStatus(creditContextRow.order?.payment_status))
                ? <PaymentBadge status={normalizePaymentStatus(creditContextRow.order?.payment_status)} labelOverride={getPaymentStatusLabel(creditContextRow.order?.payment_status)} className="pq-badge" bordered showDot={false} />
                : <span className="pq-badge pq-credit-neutral-badge">{getPaymentStatusLabel(creditContextRow.order?.payment_status)}</span>}</dd></div>
              <div><dt><Icons.Package aria-hidden="true" />Estado de orden</dt><dd>{creditContextRow.order?.status ? <StatusBadge status={creditContextRow.order.status} className="pq-badge" bordered showDot={false} /> : <span className="pq-badge pq-credit-neutral-badge">Sin contexto</span>}</dd></div>
            </dl>
          </section>
          {["resolved", "void"].includes(creditContextRow.status) && <dl className="pq-credit-context-audit">
            {creditContextRow.status === "resolved" && <div><dt><Icons.Clock aria-hidden="true" />Liquidación</dt><dd>{formatCreditDate(creditContextRow.resolved_at)} · {creditContextRow.order?.resolved_by_name || creditActorNames[creditContextRow.resolved_by] || creditContextRow.resolved_by || "Caja"}<br />{creditContextRow.resolution_note}</dd></div>}
            {creditContextRow.status === "void" && <div><dt><Icons.Clock aria-hidden="true" />Anulación</dt><dd>{formatCreditDate(creditContextRow.voided_at)} · {creditContextRow.order?.voided_by_name || creditActorNames[creditContextRow.voided_by] || creditContextRow.voided_by || "Caja"}<br />{creditContextRow.void_reason}</dd></div>}
          </dl>}
          {creditContextRow.settlement_block_reason && creditContextRow.status === "open" && <p role="status">{creditContextRow.settlement_block_reason}</p>}
        </div>}
      </Modal>

      <CreditReminderCreateModal
        open={!!creditReminderTarget}
        variant="quote"
        target={creditReminderTarget}
        form={creditReminderForm}
        onFormChange={setCreditReminderForm}
        onClose={() => { if (!creditReminderSaveLock.current) closeCreditReminderModal(); }}
        onSubmit={handleSaveCreditReminder}
        saving={creditReminderSaving}
        minReminderAt={getMinimumCreditReminderAt(creditReminderNow)}
        formatCreditDate={formatCreditDate}
        isOpenCreditReceivable={isOpenCreditReceivable}
      />

      <CreditPendingAlertModal
        open={creditPendingAlertDue && !creditPendingAlertLoading && !creditSettlementTarget && !creditReminderTarget && !creditContextRow && !selectedOrder && !paymentModalOrder && creditView !== "detail"}
        invoiceCount={creditPendingInvoicesCount}
        clientCount={creditPendingClientCount}
        clients={creditPendingClientGroups}
        saving={creditPendingAlertSaving}
        onClose={() => acknowledgeCreditPendingAlert()}
        onReview={() => acknowledgeCreditPendingAlert({ review: true })}
      />

      <CreditCustomReminderDueModal
        open={!creditPendingAlertDue && dueCreditCustomReminders.length > 0 && !creditSettlementTarget && !creditReminderTarget && !creditContextRow && !selectedOrder && !paymentModalOrder && creditView !== "detail"}
        variant="quote"
        reminders={dueCreditCustomReminders}
        completingId={creditReminderCompletingId}
        onClose={() => dismissDueCreditReminders()}
        onAcknowledge={handleAcknowledgeCreditReminder}
        onReview={handleReviewCreditReminder}
        formatCreditDate={formatCreditReminderDate}
      />

    </div>
  );
}
