import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Logo from "../assets/images/logo-neonprint.jpg";
import { supabase } from "../../supabaseClient";
import { useNavigate, useSearchParams } from "react-router-dom";
import "../css-components/page-seller.css";
import "../components/clients/AdminClientsModule.css";
import "../css-components/page-designer.css";
import "../css-components/page-production.css";
import { Icons } from "../utils/icons";
import { AssignModal } from "../components/ui/AssignModal";
import ArchiveOrderModal from "../components/ui/ArchiveOrderModal";
import FileUploadZone from "../components/ui/FileUploadZone";
import OrderReviewCard from "../components/orders/OrderReviewCard";
import OrderReviewBadge from "../components/orders/OrderReviewBadge";
import NewOrderBadge from "../components/orders/NewOrderBadge";
import {
  canArchiveOrder,
  archiveOrder,
} from "../utils/archive";
import { ORDER_STATUS, FLOW_STEPS, FLOW_STEPS_EXTERNAL, isOrderStatus, isOrderStatusIn, isPaymentProductionEligible, ARCHIVE_MODULES, getFileNameFromUrl } from "../utils/constants";
import { StatusBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { ClientFilterSelect } from "../components/ui/ClientCombobox";
import DesignerOrderTypeFilter, { DesignerQuickFilter } from "../components/orders/DesignerOrderTypeFilter";
import CreateClientModal from "../components/ui/CreateClientModal";
import MaterialFormModal from "../components/materials/MaterialFormModal";
import { useAuth } from "../hooks/useAuth";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import useOrderReturnHandoffs from "../hooks/useOrderReturnHandoffs";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import NotificationCenter from "../components/NotificationCenter";
import FileCard from "../components/FileCard";
import { formatFileSize, getOrderAssetLimit, uploadOrderAsset, validateOrderAssetSize } from "../utils/uploadOrderAsset";
import { resolveOrderAssetUrl } from "../utils/fileAccess";
import { loadClients, orderMatchesClientFilter, searchClients, formatPhone } from "../utils/clients";
import { getOrderFiles, getPreviewImage } from "../utils/orderAssets";
import { buildProductionFileRows } from "../utils/production";
import { buildProductionCatalogs } from "../utils/production";
import SharedCreateOrderModal, { Modal, ProductionFileDetailsModal } from "../components/orders/CreateOrderModal";
import DesignerEditOrderModal from "../components/orders/DesignerEditOrderModal";
import "../components/orders/DesignerEditOrderModal.css";
import ProductionAssignmentModal from "../components/orders/ProductionAssignmentModal";
import ReturnToCashierModal from "../components/orders/ReturnToCashierModal";
import ReturnToDesignerModal from "../components/orders/ReturnToDesignerModal";
import { OrderReturnHandoffPanel } from "../components/orders/OrderReturnHandoff";
import { isReturnedDesignerOrder, shouldMarkDesignerOrderEdited } from "../utils/designerOrderEdits";
import { FlowTracker } from "../components/FlowTracker";
import OrderTrackingLink from "../components/orders/OrderTrackingLink";
import { OrderParticipationTimelineContent } from "../components/orders/OrderParticipationTimeline";
import { useOrderParticipation } from "../hooks/useOrderParticipation";
import { applyOrdersSnapshot } from "../utils/orderRealtime";
import { canEditDesignerFullOrder, getActiveDesignerFiles } from "../utils/designerFullOrderEdit";
import { countDesignerGridColumns, getDesignerCardPage } from "../utils/designerCardPagination";
import { mapWithConcurrency } from "../utils/async";
import DesignerAssetPreview from "../components/designer/DesignerAssetPreview";
import DesignerAssetReviewDrawer from "../components/designer/DesignerAssetReviewDrawer";

const EDITED_ORDERS_STORAGE_KEY = "pd_edited_orders";
const PER_PAGE = 15;
const DESIGNER_CARD_PAGE_SIZE = 10;
const EMPTY_PRODUCTION_CATALOG = { materials: {}, terminations: {} };
const DESIGNER_ORDER_SELECT = [
  "id",
  "client_id",
  "client_name",
  "client_contact",
  "order_type",
  "created_at",
  "updated_at",
  "updated_by",
  "description",
  "material",
  "termination_type",
  "delivery_date",
  "status",
  "payment_status",
  "order_design_type",
  "production_authorized_at",
  "production_authorized_by",
  "operational_status",
  "is_archived",
  "return_reason",
  "returned_to_designer_at",
  "order_file_url",
  "preview_image",
  "reference_images",
  "designer_id",
  "seller_id",
  "created_by",
  "tracking_token",
  "is_archived_designer",
  "quote_id",
  "quantity",
  "order_production_files(id, order_id, url, filename, public_label, production_area_code, material_names, termination_name, design_asset_role)",
  "order_files(id, provider, bucket, object_key, original_filename, content_type, category, status, deleted_at, uploaded_by)",
].join(", ");
const isReturnedOrder = isReturnedDesignerOrder;

const canDesignerRouteInternalOrderToProduction = (order, actorId) => {
  const productionFiles = getActiveDesignerFiles(order);
  const filesReady = productionFiles.length > 0 && productionFiles.every((file) => (
    Boolean(file?.production_area_code)
  ));

  const canRouteDesign = order?.order_design_type === "INTERNAL_DESING"
    || (order?.order_design_type === "EXTERNAL_DESING" && order?.created_by === actorId);

  return Boolean(
    actorId
    && canRouteDesign
    && order?.designer_id === actorId
    && isOrderStatus(order?.status, ORDER_STATUS.IN_QUOTE)
    && isPaymentProductionEligible(order?.payment_status)
    && Boolean(order?.production_authorized_at && order?.production_authorized_by)
    && !order?.is_archived_designer
    && order?.operational_status !== "blocked"
    && filesReady
  );
};

const canDesignerSendInternalOrderToQuote = (order, actorId) => {
  const files = getActiveDesignerFiles(order);
  const filesReady = files.length > 0 && files.every((file) => (
    Boolean(file?.production_area_code)
    && Boolean(String(file?.public_label || "").trim())
  ));
  const canSendDesign = order?.order_design_type === "INTERNAL_DESING"
    || (order?.order_design_type === "EXTERNAL_DESING" && order?.created_by === actorId);

  return Boolean(
    actorId
    && canSendDesign
    && order?.designer_id === actorId
    && isOrderStatus(order?.status, ORDER_STATUS.IN_DESIGN)
    && !order?.is_archived_designer
    && order?.operational_status !== "blocked"
    && filesReady
  );
};

const canDesignerReturnInternalOrderToSales = (order, actorId) => Boolean(
  actorId && order?.created_by !== actorId && order?.order_design_type === "INTERNAL_DESING" && order?.designer_id === actorId
  && isOrderStatus(order?.status, ORDER_STATUS.IN_DESIGN) && !order?.is_archived_designer
  && order?.operational_status !== "blocked"
);

function ReturnedBadge({ compact = false }) {
  return (
    <span className={`ps-returned-badge${compact ? " compact" : ""}`} title="Orden devuelta por caja">
      Devuelta
    </span>
  );
}



const getInitials = (name) => String(name || "?")
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0]?.toUpperCase())
  .join("") || "?";

function AttachmentIndicator({ compact = false }) {
  return (
    <span
      className={`pd-attachment-indicator${compact ? " compact" : ""}`}
      title="Esta orden tiene archivos adjuntos"
      aria-label="Esta orden tiene archivos adjuntos"
    >
      <Icons.File />
      {!compact && <span>Adjuntos</span>}
    </span>
  );
}

const parseOrderFileUrls = (value) => {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    const values = Array.isArray(parsed) ? parsed : [parsed];
    return values
      .map((item) => (typeof item === "string" ? item : item?.url))
      .filter(Boolean);
  } catch {
    return String(value)
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
};

const buildDesignerAssetPath = (orderId, folder, file, prefix = "") => {
  const safeName = String(file?.name || "archivo")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "") || "archivo";
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return `orders/${orderId}/${folder}/${prefix}${suffix}-${safeName}`;
};

const getOrderFileAssetRef = (file) => {
  if (!file?.provider || !file?.bucket || !file?.object_key) return "";
  return `${file.provider === "r2" ? "r2" : "supabase"}://${file.bucket}/${file.object_key}`;
};

const DESIGNER_FILES_BUCKET = "order-docs";
const DESIGNER_PREVIEW_BUCKET = "order-previews";
const getDesignerFileStableKey = (file) => [
  file?.url || getOrderFileAssetRef(file),
  file?.filename || file?.public_label || file?.original_filename,
  file?.id,
].map((value) => String(value || "").trim()).join("\u0000");
const sortDesignerFilesByStableKey = (files) => (
  [...files].sort((left, right) => (
    getDesignerFileStableKey(left).localeCompare(getDesignerFileStableKey(right))
  ))
);

const getDesignerFilesFromOrder = (order) => {
  const seenUrls = new Map();
  const files = [];
  const addFile = (url, name, referenceName = "", sourceFile = null) => {
    const normalizedUrl = String(url || "").trim();
    if (!normalizedUrl) return;

    const existingIndex = seenUrls.get(normalizedUrl);
    if (existingIndex !== undefined) {
      const existing = files[existingIndex];
      const configuredReference = String(referenceName || "").trim();
      if (configuredReference) existing.referenceName = configuredReference;
      const physicalFileName = sourceFile?.filename || sourceFile?.original_filename;
      if (physicalFileName) existing.name = physicalFileName;
      return;
    }

    seenUrls.set(normalizedUrl, files.length);
    files.push({
      name: String(name || "").trim() || getFileNameFromUrl(normalizedUrl),
      url: normalizedUrl,
      referenceName: String(referenceName || "").trim(),
    });
  };

  getOrderFiles(order).forEach((url) => addFile(url, getFileNameFromUrl(url)));

  sortDesignerFilesByStableKey(order?.order_production_files || [])
    .filter((file) => file?.order_id === order?.id && file?.url)
    .forEach((file) => addFile(file.url, file.filename || getFileNameFromUrl(file.url), file.public_label, file));

  sortDesignerFilesByStableKey(order?.order_files || [])
    .filter((file) => (
      file?.status === "uploaded"
      && !file.deleted_at
      && ["design", "production"].includes(file.category)
      && file.bucket !== "payment-invoice"
    ))
    .forEach((file) => {
      const assetRef = getOrderFileAssetRef(file);
      addFile(assetRef, file.original_filename || getFileNameFromUrl(assetRef), file.public_label, file);
    });

  return files;
};

const CARD_ACCENTS = [
  { color: "#0f1e40", bg: "#F1F5F9", glow: "#F1F5F9" },
  { color: "#1E40AF", bg: "#dbeafe", glow: "#dbeafe" },
  { color: "#EF4444", bg: "#FEE2E2", glow: "#FEE2E2" },
  { color: "#F97316", bg: "#FFF7ED", glow: "#FFF7ED" },
];

function MetricCard({ icon, label, value, sub, accentIdx = 0 }) {
  const acc = CARD_ACCENTS[accentIdx];
  return (
    <div className="pd-metric-card">
      <div className="pd-metric-glow" style={{ background: acc.glow }} />
      <div className="pd-metric-icon" style={{ background: acc.bg, color: acc.color }}>
        {icon}
      </div>
      <div className="pd-metric-copy">
        <div className="pd-metric-value">{value}</div>
        <div className="pd-metric-label">{label}</div>
        {sub && <div className="pd-metric-sub" style={{ color: acc.color }}>{sub}</div>}
      </div>
    </div>
  );
}

function DesignerSkeletonLine({ className = "" }) {
  return <span className={`pd-skeleton-shape ${className}`} aria-hidden="true" />;
}

function DesignerVoucherSkeleton({ overlay = false }) {
  return (
    <div className={`pd-preview-skeleton${overlay ? " pd-preview-skeleton--overlay" : ""}`} aria-busy="true">
      <DesignerSkeletonLine className="pd-preview-skeleton__image" />
      <span className="pd-sr-only" role="status" aria-live="polite">Cargando voucher...</span>
    </div>
  );
}

function DesignerOrderTableSkeleton({ rows, columns }) {
  return (
    <>
      <tr className="pd-sr-only"><td colSpan={columns}><span role="status" aria-live="polite">Cargando órdenes...</span></td></tr>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr className="pd-skeleton-row" aria-hidden="true" key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <td key={columnIndex}>
              {columnIndex === 0 ? <div className="pd-skeleton-client"><DesignerSkeletonLine className="pd-skeleton-avatar" /><DesignerSkeletonLine className="pd-skeleton-line pd-skeleton-line--client" /></div> :
                columnIndex === columns - 1
                  ? <DesignerSkeletonLine className="pd-skeleton-action" />
                  : <DesignerSkeletonLine className={`pd-skeleton-line pd-skeleton-line--cell-${columnIndex}`} />}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function DesignerOrderCardsSkeleton() {
  return (
    <div className="ps-cards-grid pd-skeleton-region" aria-busy="true" aria-label="Cargando órdenes">
      <span className="pd-sr-only" role="status" aria-live="polite">Cargando órdenes...</span>
      {Array.from({ length: DESIGNER_CARD_PAGE_SIZE }, (_, index) => (
        <article className="ps-order-card pd-order-card-skeleton" aria-hidden="true" key={index}>
          <div className="ps-order-card-client"><DesignerSkeletonLine className="pd-skeleton-avatar" /><div className="ps-order-card-client-main"><DesignerSkeletonLine className="pd-skeleton-line pd-skeleton-line--client" /><div className="ps-order-card-client-badges"><DesignerSkeletonLine className="pd-skeleton-pill" /></div></div></div>
          <div className="ps-order-card-fields">{[0, 1, 2, 3].map((field) => <div className="ps-order-card-field" key={field}><DesignerSkeletonLine className="pd-skeleton-line pd-skeleton-line--label" /><DesignerSkeletonLine className="pd-skeleton-line pd-skeleton-line--value" /></div>)}</div>
          <div className="ps-order-card-footer"><DesignerSkeletonLine className="pd-skeleton-line pd-skeleton-line--date" /><div className="ps-order-card-actions"><DesignerSkeletonLine className="pd-skeleton-action" /><DesignerSkeletonLine className="pd-skeleton-action" /></div></div>
        </article>
      ))}
    </div>
  );
}

function OrdersLoadError({ onRetry }) {
  return <div className="pd-orders-load-error" role="alert"><span>No se pudieron cargar las órdenes.</span><button type="button" onClick={onRetry}>Reintentar</button></div>;
}

function DesignerHistorySkeleton() {
  return (
    <section className="order-detail-section designer-order-modal__history pd-history-skeleton" aria-busy="true" aria-label="Historial de participación" style={{ background: "var(--surface)", padding: 16, marginBottom: 18 }}>
      <p><Icons.Clock /> Historial de Participación</p>
      <span className="pd-sr-only" role="status" aria-live="polite">Cargando historial...</span>
      {[0, 1, 2].map((item) => <div className="pd-history-skeleton-row" aria-hidden="true" key={item}><DesignerSkeletonLine className="pd-history-skeleton-icon" /><div><DesignerSkeletonLine className="pd-skeleton-line pd-history-skeleton-name" /><DesignerSkeletonLine className="pd-skeleton-line pd-history-skeleton-description" /><DesignerSkeletonLine className="pd-skeleton-line pd-history-skeleton-date" /></div></div>)}
    </section>
  );
}

export function OrderDetailModal({
  open = true,
  onClose,
  order,
  designerFiles,
  designerPreview,
  onRefresh,
  onSendToQuotation,
  quotationSending,
  pendingReview,
  onAcknowledgeReview,
  reviewAcknowledging,
  reviewError,
  returnHandoff,
  returnHistory,
  onReturnToCashier,
  currentUserId,
  onOpenProductionAssignment,
  productionActionLoading = false,
  productionCatalog = null,
  loadProductionCatalogs,
  focusDesignFilesOnOpen = false,
  onDesignFilesNavigationConsumed,
}) {
  const participation = useOrderParticipation(order?.id);
  const [reviewAsset, setReviewAsset] = useState(null);
  const [participationHistoryOpen, setParticipationHistoryOpen] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const drawerCloseTimeoutRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [pendingFiles, setPendingFiles] = useState([]);
  const [pendingFileAreas, setPendingFileAreas] = useState([]);
  const [pendingFileLabels, setPendingFileLabels] = useState([]);
  const [pendingDetailsIndices, setPendingDetailsIndices] = useState([]);
  const [fallbackProductionCatalog, setFallbackProductionCatalog] = useState(null);
  const [fileDetailsTarget, setFileDetailsTarget] = useState(null);
  const [fileDetailsSaving, setFileDetailsSaving] = useState(false);
  const [orderUpdatedAt, setOrderUpdatedAt] = useState(order?.updated_at || null);
  const [pendingPreview, setPendingPreview] = useState(null);
  const [pendingPreviewName, setPendingPreviewName] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removingFileId, setRemovingFileId] = useState(null);
  const [removingPreview, setRemovingPreview] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState("");
  const [saveError, setSaveError] = useState(null);
  const [missingAreaIndices, setMissingAreaIndices] = useState([]);
  const [missingLabelIndices, setMissingLabelIndices] = useState([]);

  useEffect(() => {
    setParticipationHistoryOpen(false);
  }, [order?.id]);
  const [sellerName, setSellerName] = useState("");
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState("");
  const [resolvedPreviewUrl, setResolvedPreviewUrl] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const designerPreviewInputRef = useRef(null);
  const designFilesRef = useRef(null);

  const handleScrollToDesignFiles = useCallback(() => {
    if (!designFilesRef.current) return;
    const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    designFilesRef.current?.scrollIntoView?.({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
    designFilesRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open || !focusDesignFilesOnOpen) return;
    handleScrollToDesignFiles();
    onDesignFilesNavigationConsumed?.(null);
  }, [focusDesignFilesOnOpen, handleScrollToDesignFiles, onDesignFilesNavigationConsumed, open, order?.id]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => () => window.clearTimeout(drawerCloseTimeoutRef.current), []);

  useEffect(() => {
    if (!reviewAsset?.revoke) return undefined;
    const objectUrl = reviewAsset.url;
    return () => URL.revokeObjectURL(objectUrl);
  }, [reviewAsset?.url, reviewAsset?.revoke]);

  const isDesignerCreatedOrder = Boolean(
    order?.seller_id == null
    && order?.designer_id
    && order?.created_by === order.designer_id
  );
  const trackerSteps = isDesignerCreatedOrder
    ? FLOW_STEPS.filter((step) => step.key !== ORDER_STATUS.PENDING)
    : order?.order_design_type === "EXTERNAL_DESING"
      ? FLOW_STEPS_EXTERNAL
      : FLOW_STEPS;
  const participationTimeline = useMemo(() => {
    if (!isDesignerCreatedOrder || !Array.isArray(participation.timeline)) {
      return participation.timeline;
    }

    return participation.timeline.map((entry) => (
      entry?.action === "Creó la orden" && entry.user_id === order.created_by
        ? { ...entry, role: "design", role_label: "Diseñador" }
        : entry
    ));
  }, [isDesignerCreatedOrder, order?.created_by, participation.timeline]);

  const persistedPreviewRef = designerPreview || order?.preview_image || "";
  const displayPreview = removingPreview ? "" : (pendingPreviewUrl || resolvedPreviewUrl);

  useEffect(() => {
    setOrderUpdatedAt(order?.updated_at || null);
  }, [order?.id, order?.updated_at]);

  useEffect(() => {
    if (loadProductionCatalogs) {
      void loadProductionCatalogs();
      return undefined;
    }

    let cancelled = false;

    Promise.all([
      supabase.from("materials").select("name,production_area_code").not("production_area_code", "is", null),
      supabase.from("production_terminations").select("name,production_area_code"),
    ]).then(([materialsResult, terminationsResult]) => {
      if (cancelled || materialsResult.error || terminationsResult.error) return;
      setFallbackProductionCatalog(buildProductionCatalogs(materialsResult.data || [], terminationsResult.data || []));
    }).catch(() => {});

    return () => { cancelled = true; };
  }, [loadProductionCatalogs]);

  const activeProductionCatalog = productionCatalog || fallbackProductionCatalog || EMPTY_PRODUCTION_CATALOG;

  useEffect(() => {
    if (!pendingPreview) {
      setPendingPreviewUrl("");
      return undefined;
    }

    const objectUrl = URL.createObjectURL(pendingPreview);
    setPendingPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [pendingPreview]);

  useEffect(() => {
    let cancelled = false;

    if (!persistedPreviewRef || pendingPreview) {
      setResolvedPreviewUrl("");
      setPreviewLoading(Boolean(pendingPreview));
      setPreviewError("");
      return () => { cancelled = true; };
    }

    setPreviewLoading(true);
    setPreviewError("");
    setResolvedPreviewUrl("");
    resolveOrderAssetUrl(persistedPreviewRef)
      .then((url) => {
        if (!url) throw new Error("No se pudo generar el enlace temporal de la imagen.");
        if (!cancelled) setResolvedPreviewUrl(url);
      })
      .catch((error) => {
        if (!cancelled) {
          setPreviewError(error?.message || "No se pudo cargar la imagen guardada.");
          setPreviewLoading(false);
        }
      });

    return () => { cancelled = true; };
  }, [pendingPreview, persistedPreviewRef]);

  useEffect(() => {
    if (order?.seller_name) {
      setSellerName(order.seller_name);
      return;
    }
    const sellerId = order?.seller_id;
    const fallbackId = order?.created_by;
    const idToLookup = sellerId || fallbackId;
    if (!idToLookup) {
      setSellerName("");
      return;
    }
    supabase
      .from("profiles")
      .select("name")
      .eq("id", idToLookup)
      .single()
      .then(({ data }) => {
        if (data?.name) {
          setSellerName(data.name);
          return;
        }
        if (sellerId && fallbackId && fallbackId !== sellerId) {
          return supabase
            .from("profiles")
            .select("name")
            .eq("id", fallbackId)
            .single()
            .then(({ data: fb }) => {
              setSellerName(fb?.name || "");
            });
        }
        setSellerName("");
      })
      .catch(() => setSellerName(""));
  }, [order?.seller_name, order?.seller_id, order?.created_by]);

  if (!order) return null;
  
  const created = new Date(order.created_at).toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" });
  const canEditDesignerAssets = isOrderStatus(order.status, ORDER_STATUS.IN_DESIGN);
  const isCancelledReadonly = order.is_archived_designer && isOrderStatus(order.status, ORDER_STATUS.CANCELLED);
  const readonlyMessage =
    isCancelledReadonly
      ? "Esta orden está en modo lectura porque fue cancelada."
      : isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
        ? "Esta orden está en modo lectura mientras permanece en caja."
        : "Esta orden está en modo lectura según su estado actual.";
  const returnedReason = String(order.return_reason || "").trim();
  const canRouteToProduction = Boolean(
    onOpenProductionAssignment
    && canDesignerRouteInternalOrderToProduction(order, currentUserId)
  );
  
  const handleFileSelect = (filesOrEvent, { showError } = {}) => {
    if (!canEditDesignerAssets) return;
    const files = Array.from(filesOrEvent?.target?.files || filesOrEvent || []);
    const acceptedFiles = [];
    const rejectedFiles = [];

    files.forEach((file) => {
      const sizeError = validateOrderAssetSize({ bucket: DESIGNER_FILES_BUCKET, file });
      if (sizeError) {
        rejectedFiles.push(sizeError);
      } else {
        acceptedFiles.push(file);
      }
    });

    if (acceptedFiles.length > 0) {
      const firstNewFileIndex = pendingFiles.length;
      setPendingFiles(prev => [...prev, ...acceptedFiles]);
      setPendingFileAreas(prev => [...prev, ...acceptedFiles.map(() => "")]);
      setPendingFileLabels(prev => [...prev, ...acceptedFiles.map(() => "")]);
      setPendingDetailsIndices(prev => [
        ...prev,
        ...acceptedFiles.slice(1).map((_, offset) => firstNewFileIndex + offset + 1),
      ]);
      setFileDetailsTarget({ type: "pending", index: firstNewFileIndex, file: acceptedFiles[0] });
    }

    if (rejectedFiles.length > 0) {
      const message = rejectedFiles.join(" ");
      if (showError) {
        showError(message);
      } else {
        setSaveError(message);
      }
    } else {
      setSaveError(null);
    }
    setSaveSuccess(false);
    setMissingAreaIndices([]);
    setMissingLabelIndices([]);
    if (rejectedFiles.length > 0) {
      requestAnimationFrame(() => {
        const el = document.querySelector(".pd-upload-area");
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
    if (filesOrEvent?.target) filesOrEvent.target.value = "";
  };

  const handlePreviewSelect = (filesOrEvent, { showError } = {}) => {
    if (!canEditDesignerAssets) return;
    const file = Array.from(filesOrEvent?.target?.files || filesOrEvent || [])[0];
    if (file) {
      const sizeError = validateOrderAssetSize({ bucket: DESIGNER_PREVIEW_BUCKET, file });

      if (sizeError) {
        if (showError) {
          showError(sizeError);
        } else {
          setSaveError(sizeError);
        }
        requestAnimationFrame(() => {
          const el = document.querySelector(".file-upload-zone, .pd-preview-container");
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        if (filesOrEvent?.target) filesOrEvent.target.value = "";
        return;
      }

      setPendingPreview(file);
      setPendingPreviewName(file.name);
      setSaveError(null);
      setSaveSuccess(false);
    }
    if (filesOrEvent?.target) filesOrEvent.target.value = "";
  };
  
  const removePendingFile = (index) => {
    if (!canEditDesignerAssets) return;
    setPendingFiles(prev => prev.filter((_, i) => i !== index));
    setPendingFileAreas(prev => prev.filter((_, i) => i !== index));
    setPendingFileLabels(prev => prev.filter((_, i) => i !== index));
    setPendingDetailsIndices(prev => prev
      .filter((pendingIndex) => pendingIndex !== index)
      .map((pendingIndex) => (pendingIndex > index ? pendingIndex - 1 : pendingIndex)));
    setSaveSuccess(false);
    setMissingAreaIndices([]);
  };

  const handleRemovePersistedFile = async (file) => {
    if (!canEditDesignerAssets || !file?.productionFile?.id || removingFileId) return;

    setRemovingFileId(file.productionFile.id);
    setSaveError(null);
    setSaveSuccess(false);
    setSaveSuccessMessage("");

    try {
      const { error } = await supabase.rpc("designer_remove_order_file", {
        p_order_id: order.id,
        p_file_id: file.productionFile.id,
        p_expected_updated_at: orderUpdatedAt || order.updated_at,
      });
      if (error) throw error;

      await onRefresh?.();
      setSaveSuccessMessage("Archivo eliminado de la orden correctamente.");
      setSaveSuccess(true);
    } catch (error) {
      console.error("Error removing design file:", error);
      setSaveError(
        error?.message === "ORDER_STALE"
          ? "La orden cambió mientras la revisabas. Actualízala antes de volver a intentarlo."
          : error?.message || "No se pudo eliminar el archivo. Inténtalo nuevamente.",
      );
    } finally {
      setRemovingFileId(null);
    }
  };

  const selectedFileDetails = fileDetailsTarget?.type === "pending"
    ? {
      publicLabel: pendingFileLabels[fileDetailsTarget.index] || "",
      areaCode: pendingFileAreas[fileDetailsTarget.index] || "",
    }
    : fileDetailsTarget?.file?.productionFile
      ? {
        publicLabel: fileDetailsTarget.file.productionFile.public_label || "",
        areaCode: fileDetailsTarget.file.productionFile.production_area_code || "",
      }
      : null;

  const handleSaveFileDetails = async (details) => {
    if (!fileDetailsTarget) return;

    if (fileDetailsTarget.type === "pending") {
      const index = fileDetailsTarget.index;
      setPendingFileLabels((current) => current.map((label, currentIndex) => currentIndex === index ? details.publicLabel : label));
      setPendingFileAreas((current) => current.map((area, currentIndex) => currentIndex === index ? details.areaCode : area));
      setMissingAreaIndices([]);
      setMissingLabelIndices([]);
      return;
    }

    const productionFile = fileDetailsTarget.file?.productionFile;
    if (!productionFile?.url) throw new Error("No se encontraron los datos de producción del archivo.");

    setFileDetailsSaving(true);
    try {
      const { data, error } = await supabase.rpc("save_order_production_file_specifications", {
        p_order_id: order.id,
        p_expected_updated_at: orderUpdatedAt || order.updated_at,
        p_specifications: [{
          url: productionFile.url,
          public_label: details.publicLabel,
          production_area_code: details.areaCode,
        }],
      });
      if (error) throw error;
      setOrderUpdatedAt(data?.updated_at || orderUpdatedAt);
      await onRefresh?.();
    } finally {
      setFileDetailsSaving(false);
    }
  };

  const handleRemovePersistedPreview = async () => {
    if (!canEditDesignerAssets || !persistedPreviewRef || removingPreview || removingFileId) return;

    setRemovingPreview(true);
    setSaveError(null);
    setSaveSuccess(false);
    setSaveSuccessMessage("");

    try {
      const { error } = await supabase.rpc("designer_remove_order_preview", {
        p_order_id: order.id,
        p_expected_updated_at: orderUpdatedAt || order.updated_at,
      });
      if (error) throw error;

      await onRefresh?.();
      setSaveSuccessMessage("Voucher de la orden eliminado correctamente.");
      setSaveSuccess(true);
    } catch (error) {
      console.error("Error removing design preview:", error);
      setSaveError(
        error?.message === "ORDER_STALE"
          ? "La orden cambió mientras la revisabas. Actualízala antes de volver a intentarlo."
          : error?.message || "No se pudo eliminar el voucher de la orden. Inténtalo nuevamente.",
      );
    } finally {
      setRemovingPreview(false);
    }
  };

  const handleSave = async () => {
    if (!canEditDesignerAssets) return;
    const missingAreas = pendingFiles
      .map((_, i) => (!pendingFileAreas[i] ? i : -1))
      .filter(i => i !== -1);
    const missingLabels = pendingFiles
      .map((_, i) => (!pendingFileLabels[i]?.trim() ? i : -1))
      .filter(i => i !== -1);
    setMissingAreaIndices(missingAreas);
    setMissingLabelIndices(missingLabels);

    if (missingAreas.length > 0 || missingLabels.length > 0) {
      setSaveError("missing-area");
      requestAnimationFrame(() => {
        const el = document.querySelector(".pd-file-missing");
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
    setSaving(true);
    setSaveSuccess(false);
    setSaveError(null);
    setMissingAreaIndices([]);
    setMissingLabelIndices([]);
    
    try {
      const updateData = {};
      let productionRows = [];
      const uploadTasks = pendingFiles.map((file, index) => ({
        kind: "design-file",
        index,
        file,
        bucket: DESIGNER_FILES_BUCKET,
        path: buildDesignerAssetPath(order.id, "files", file),
      }));
      if (pendingPreview) {
        uploadTasks.push({
          kind: "voucher",
          file: pendingPreview,
          bucket: DESIGNER_PREVIEW_BUCKET,
          path: buildDesignerAssetPath(order.id, "preview", pendingPreview, "preview-"),
        });
      }
      const uploadedAssets = await mapWithConcurrency(uploadTasks, 2, async (task) => {
        const url = await uploadOrderAsset({ bucket: task.bucket, path: task.path, file: task.file });
        if (!url) throw new Error(`No se pudo obtener la URL pública de ${task.file.name}.`);
        return { ...task, url };
      });

      if (pendingFiles.length > 0) {
        const fileUrls = uploadedAssets.filter((asset) => asset.kind === "design-file").map((asset) => asset.url);
        
        if (fileUrls.length > 0) {
          const existingUrls = parseOrderFileUrls(order.order_file_url);

          productionRows = buildProductionFileRows({
            orderId: order.id,
            urls: fileUrls,
            files: pendingFiles,
            areaCodes: pendingFileAreas,
            publicLabels: pendingFileLabels,
            userId: order.designer_id,
          });

          updateData.order_file_url = JSON.stringify([...existingUrls, ...fileUrls]);
        }
      }
      
      if (pendingPreview) {
        updateData.preview_image = uploadedAssets.find((asset) => asset.kind === "voucher")?.url;
      }
      
      if (Object.keys(updateData).length > 0 || productionRows.length > 0) {
        const { error: updateError } = await supabase.rpc("designer_update_order_with_file_specifications", {
          p_order_id: order.id,
          p_expected_updated_at: orderUpdatedAt || order.updated_at,
          p_changes: updateData,
          p_new_production_files: productionRows,
        });
        if (updateError) throw updateError;
      }

      if (onRefresh) await onRefresh();
      
      setPendingFiles([]);
      setPendingFileAreas([]);
      setPendingFileLabels([]);
      setPendingDetailsIndices([]);
      setPendingPreview(null);
      setPendingPreviewName(null);
      setSaveSuccessMessage("Archivos guardados correctamente.");
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      console.error("Error saving:", error);
      setSaveError(error?.message || "Error al guardar los archivos");
    } finally {
      setSaving(false);
    }
  };
  
  const handleClose = () => {
    if (drawerClosing) return;
    setDrawerClosing(true);
    // Keep the drawer mounted beyond its 200ms CSS animation. Matching the
    // animation duration exactly can unmount it before the browser paints the
    // closing class when a frame is delayed.
    drawerCloseTimeoutRef.current = window.setTimeout(() => {
      setPendingFiles([]);
      setPendingFileAreas([]);
      setPendingFileLabels([]);
      setPendingDetailsIndices([]);
      setPendingPreview(null);
      setSaveSuccess(false);
      setSaveSuccessMessage("");
      setSaveError(null);
      setFileDetailsTarget(null);
      onCloseRef.current?.();
    }, 280);
  };
  
  const hasChanges = pendingFiles.length > 0 || pendingPreview !== null;
  
  const dbFiles = parseOrderFileUrls(order.order_file_url).map((url, i) => ({
    name: url.split('/').pop() || `archivo-${i + 1}`,
    url,
  }));
  
  const productionFilesByUrl = new Map(
    (order.order_production_files || [])
      .filter((file) => file?.id && file?.order_id === order.id && file?.url)
      .map((file) => [file.url, file]),
  );
  const allFiles = [...(designerFiles || []), ...dbFiles];
  const uniqueFiles = allFiles
    .filter((file, index, files) => files.findIndex((item) => item.url === file.url) === index)
    .map((file) => ({ ...file, productionFile: productionFilesByUrl.get(file.url) }));
  const effectivePersistedFiles = uniqueFiles.filter((file) => file.productionFile?.id !== removingFileId);
  const hasPersistedPreview = Boolean(persistedPreviewRef) && !removingPreview;
  const hasPreview = Boolean(pendingPreview || hasPersistedPreview);
  const hasRequiredAssets = effectivePersistedFiles.length + pendingFiles.length > 0 && hasPreview;
  const hasPersistedRequiredAssets = effectivePersistedFiles.length > 0 && hasPersistedPreview;
  const persistedFilesAreConfigured = effectivePersistedFiles.length > 0 && effectivePersistedFiles.every((file) => (
    Boolean(file.productionFile?.public_label?.trim())
    && Boolean(file.productionFile?.production_area_code)
  ));
  const pendingFilesAreConfigured = pendingFiles.every((_, index) => (
    Boolean(pendingFileAreas[index])
    && Boolean(pendingFileLabels[index]?.trim())
  ));
  const canSaveChanges = canEditDesignerAssets
    && hasChanges
    && (pendingFiles.length === 0 || (hasRequiredAssets && pendingFilesAreConfigured))
    && !saving
    && !removingFileId
    && !removingPreview;
  const canSendToQuotation = canEditDesignerAssets
    && hasPersistedRequiredAssets
    && persistedFilesAreConfigured
    && !hasChanges
    && !removingFileId
    && !removingPreview;
  const sendToQuotationBlockReason = !canEditDesignerAssets
    ? readonlyMessage
    : effectivePersistedFiles.length === 0
      ? "Guarda al menos un archivo de diseño antes de enviar a Caja."
      : !hasPersistedPreview
        ? "Guarda la orden de trabajo antes de enviar a Caja."
        : hasChanges
          ? "Guarda los cambios pendientes de los archivos y del voucher de la orden antes de enviar a Caja."
          : !persistedFilesAreConfigured
            ? "Completa y guarda los detalles de cada archivo antes de enviar a Caja."
            : removingFileId || removingPreview
              ? "Espera a que termine la actualización de archivos antes de enviar a Caja."
              : "";
  const workSummary = hasChanges
    ? { label: "Pendiente", icon: <Icons.Clock />, tone: "is-warning" }
    : canSendToQuotation
      ? { label: "Completado", icon: <Icons.Check />, tone: "is-ready" }
      : canEditDesignerAssets
        ? { label: "Editable", icon: <Icons.Edit />, tone: "is-editable" }
        : isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
          ? { label: "En revisión", icon: <Icons.Search />, tone: "is-review" }
          : { label: "Completado", icon: <Icons.Check />, tone: "is-ready" };
  return (
    <Modal
      open={open && Boolean(order)}
      onClose={handleClose}
      title={`Orden #${order.id?.slice(0, 8).toUpperCase()}`}
      headerActions={(
        <>
          {canEditDesignerAssets && (
            <button type="button" className="designer-order-detail-upload-jump" onClick={handleScrollToDesignFiles}>
              <Icons.Upload aria-hidden="true" />
              <span>Subir archivos</span>
            </button>
          )}
          <OrderTrackingLink
            orderId={order.id}
            trackingToken={order.tracking_token}
            compact
            compactLabel="Link de seguimiento"
            compactIcon="paperclip"
          />
        </>
      )}
      footer={(
        <div className="designer-order-modal__footer">
          {canEditDesignerAssets && (
            <button
              className="designer-order-modal__button designer-order-modal__button--quotation"
              onClick={() => returnHandoff ? onReturnToCashier?.(returnHandoff) : onSendToQuotation?.(order)}
              disabled={!canSendToQuotation || quotationSending || Boolean(removingFileId)}
              title={canSendToQuotation ? undefined : sendToQuotationBlockReason}
              aria-describedby={canSendToQuotation ? undefined : "designer-send-to-cashier-requirements"}
            >
              {quotationSending ? (
                <>
                  <span className="designer-order-modal__spinner"></span>
                  Enviando...
                </>
              ) : (
                <>
                  <Icons.Send />
                  {returnHandoff ? "Regresar a Caja" : "Enviar a caja"}
                </>
              )}
            </button>
          )}
          {canRouteToProduction && (
            <button
              className="designer-order-modal__button designer-order-modal__button--production"
              type="button"
              onClick={() => onOpenProductionAssignment(order)}
              disabled={productionActionLoading}
            >
              <Icons.Package />
              {productionActionLoading ? "Preparando..." : "Enviar a Producción"}
            </button>
          )}
          {!canSendToQuotation && canEditDesignerAssets && (
            <p id="designer-send-to-cashier-requirements" className="sr-only">{sendToQuotationBlockReason}</p>
          )}
          <button
            className="designer-order-modal__button designer-order-modal__button--primary"
            onClick={handleSave}
            disabled={!canSaveChanges}
          >
            {saving ? (
              <>
                <span className="designer-order-modal__spinner"></span>
                Guardando...
              </>
            ) : (
              <>
                <Icons.Check />
                Guardar archivos
              </>
            )}
          </button>
        </div>
      )}
      wide
      stickyHeader
      hideStripe
      closeOnBackdrop
      closeOnEscape
      className={`designer-order-detail-drawer${drawerClosing ? " is-closing" : ""}`}
      overlayClassName={`designer-order-detail-drawer-overlay${drawerClosing ? " is-closing" : ""}`}
    >
    <section className="designer-order-detail-view" aria-label="Detalles de la orden">
      <div className="designer-order-modal">
        <div className="designer-order-modal__stripe"></div>
        {/* Body del modal de detalles de orden de diseñador */}
        <div className="designer-order-modal__body">
          {/* Sección de progreso de la orden de diseñador*/}
          <section className="designer-order-modal__flow-section" aria-label="Progreso de la orden">
            <div className="designer-order-modal__flow" tabIndex={0} aria-label="Etapas de la orden">
              <FlowTracker
                status={order.status}
                steps={trackerSteps}
              />
            </div>
          </section>

          {/* Sección de resumen de la orden de diseñador*/}
          <div className="designer-order-modal__summary" aria-label="Resumen de la orden">
            {/* Item de estado de la orden de diseñador*/}
            <div className="designer-order-modal__summary-item">
              <span><Icons.CheckCircle /> Estado</span>
              <StatusBadge status={order.status} className="designer-order-modal__summary-badge" bordered order={order} />
            </div>
            {/* Item de archivos de la orden de diseñador*/}
            <div className="designer-order-modal__summary-item">
              <span><Icons.Paperclip /> Archivos</span>
              <strong className="acm-badge info designer-order-modal__summary-badge designer-order-modal__summary-badge-files">
                {uniqueFiles.length.toLocaleString("es-DO")} Archivos
              </strong>
            </div>
            {/* Item de voucher de la orden de diseñador*/}
            <div className="designer-order-modal__summary-item">
              <span><Icons.Eye />Voucher</span>
              <strong className={`designer-order-modal__summary-badge designer-order-modal__summary-badge-preview ${hasPreview ? "is-ready" : "is-pending"}`}>
                {hasPreview ? "Cargada" : "Pendiente"}
              </strong>
            </div>
            {/* Item de trabajo de la orden de diseñador*/}
            <div className={`designer-order-modal__summary-item ${workSummary.tone}`}>
              <span><Icons.Package /> Trabajo</span>
              <strong className="designer-order-modal__work-status">
                {workSummary.icon}
                {workSummary.label}
              </strong>
            </div>
          </div>

          <section className="designer-order-modal__history-disclosure" aria-label="Historial de participación">
            <button
              type="button"
              id="designer-order-participation-history-toggle"
              className="designer-order-modal__history-toggle"
              aria-expanded={participationHistoryOpen}
              aria-controls="designer-order-participation-history"
              onClick={() => setParticipationHistoryOpen((current) => !current)}
            >
              <span><Icons.Clock aria-hidden="true" /> Ver historial de participación</span>
              <Icons.ChevronDown className={participationHistoryOpen ? "is-open" : ""} aria-hidden="true" />
            </button>
            <div
              id="designer-order-participation-history"
              className={`designer-order-modal__history-panel${participationHistoryOpen ? " is-open" : ""}`}
              aria-labelledby="designer-order-participation-history-toggle"
              aria-hidden={!participationHistoryOpen}
            >
              <div className="designer-order-modal__history-panel-inner">
                {participation.loading ? <DesignerHistorySkeleton /> : (
                  <OrderParticipationTimelineContent
                    timeline={participationTimeline}
                    loading={false}
                    error={participation.error}
                    sectionClassName="designer-order-modal__history"
                  />
                )}
              </div>
            </div>
          </section>

          {saveSuccess && (
            <div className="pd-alert pd-alert-success">
              <Icons.Check />
              {saveSuccessMessage || "Archivos guardados correctamente."}
            </div>
          )}
          
          {saveError === "missing-area" && (
            <div className="pd-alert pd-alert-error">
              <Icons.X />
              <div>
                <div className="pd-file-error-title">Datos de producción requeridos</div>
                <div className="pd-file-error-desc">
                  No es posible guardar los cambios porque uno o más archivos adjuntos no tienen su área, materiales o terminación asignados.
                  <br />
                  Completa todos los datos de producción para cada archivo antes de continuar.
                </div>
              </div>
            </div>
          )}
          {saveError && saveError !== "missing-area" && (
            <div className="pd-alert pd-alert-error">
              <Icons.X />
              {saveError}
            </div>
          )}
          
          <div className="designer-order-modal__content-grid">
            <div className="designer-order-modal__card">
              <div className="designer-order-modal__card-title">
                <Icons.User />
                <h4>Información del Cliente</h4>
              </div>
              <div className="designer-order-modal__rows">
                <div className="designer-order-modal__info-row">

            <Icons.User />
                  <div><span>Cliente</span><strong>{order.client_name || "No especificado"}</strong></div>
                </div>
                <div className="designer-order-modal__info-row">
                  <Icons.User />
                  <div><span>Vendedor</span><strong>{sellerName || "No especificado"}</strong></div>
                </div>
                <div className="designer-order-modal__info-row">
                  <Icons.Phone />
                  <div><span>Teléfono</span>
                    {order.client_contact ? (
                      <a
                        href={`https://wa.me/${order.client_contact.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pd-whatsapp-btn"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                        {formatPhone(order.client_contact)}
                      </a>
                    ) : <strong>No especificado</strong>}
                  </div>
                </div>
                <div className="designer-order-modal__info-row">
                  <Icons.Package />
                  <div><span>Tipo de Orden</span><strong>
                    {order.order_type === "orden 911" ? "⚡ 911 - Urgente" : "Normal"}
                  </strong></div>
                </div>
                <div className="designer-order-modal__info-row">
                  <Icons.Calendar />
                  <div><span>Fecha de Creación</span><strong>{created}</strong></div>
                </div>
              </div>
            </div>

            <div className="designer-order-modal__card">
              <div className="designer-order-modal__card-title">
                <Icons.Clipboard />
                <h4>Trabajo</h4>
                {isReturnedOrder(order) && <ReturnedBadge />}
              </div>
              <div className="designer-order-modal__rows">
                <div className="designer-order-modal__info-row">
                  <Icons.FileText />
                  <div><span>Descripción</span><strong>{order.description || "Sin descripción"}</strong></div>
                </div>
                <div className="designer-order-modal__info-row">
                  <Icons.Package />
                  <div><span>Material</span><strong>{order.material || "No especificado"}</strong></div>
                </div>
                <div className="designer-order-modal__info-row">
                  <Icons.Package />
                  <div><span>Terminación</span><strong>{order.termination_type || "No especificada"}</strong></div>
                </div>
                <div className="designer-order-modal__info-row">
                  <Icons.Calendar />
                  <div><span>Fecha de entrega</span><strong>{order.delivery_date ? new Date(`${String(order.delivery_date).slice(0, 10)}T12:00:00`).toLocaleDateString("es-DO") : "No especificada"}</strong></div>
                </div>
                {order.width && order.height && (
                  <div className="designer-order-modal__info-row">
                    <Icons.Maximize />
                    <div><span>Dimensiones</span><strong>{order.width} x {order.height} cm</strong></div>
                  </div>
                )}
                {order.quantity && (
                  <div className="designer-order-modal__info-row">
                    <Icons.Hash />
                    <div><span>Cantidad</span><strong>{order.quantity} unidades</strong></div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <OrderReviewCard
            pendingReview={pendingReview}
            onAcknowledge={onAcknowledgeReview}
            acknowledging={reviewAcknowledging}
            error={reviewError}
          />

          {isReturnedOrder(order) && (
            <div className="designer-order-modal__card">
              <div className="designer-order-modal__card-title">
                <Icons.X />
                <h4>Motivo de devolución</h4>
              </div>
              <div className="pd-return-note">
                <p>{returnedReason}</p>
              </div>
            </div>
          )}
          <OrderReturnHandoffPanel incomingHandoff={returnHandoff} history={returnHistory} />
          
          <div className="designer-order-modal__card designer-order-modal__voucher-card">
            <div className="designer-order-modal__card-title designer-order-modal__card-title--voucher">
              <Icons.Image />
              <h4>Voucher de la orden <span className="pd-asset-requirement">(Obligatorio)</span></h4>
            </div>
            
            <div className={`pd-preview-container${previewLoading ? " is-loading" : ""}`}>
              {displayPreview ? (
                <>
                  <img
                    src={displayPreview}
                    alt="Voucher de la orden"
                    className={`pd-preview-image${previewLoading ? " is-loading" : ""}`}
                    onLoad={() => {
                      setPreviewLoading(false);
                      setPreviewError("");
                    }}
                    onError={() => {
                      setResolvedPreviewUrl("");
                      setPreviewError("Ocurrió un problema. Inténtalo nuevamente en unos minutos.");
                      setPreviewLoading(false);
                    }}
                  />
                  {previewLoading && (
                    <DesignerVoucherSkeleton overlay />
                  )}
                  {pendingPreview && <span className="pd-preview-badge">Nuevo</span>}
                  {pendingPreviewName && <span className="pd-file-name-badge">{pendingPreviewName}</span>}
                  <div className="pd-preview-overlay">
                    <button type="button" aria-label="Revisar voucher de la orden" onClick={() => setReviewAsset({ url: displayPreview, name: "Voucher de la orden", type: "image" })} className="pd-file-action" style={{ background: 'white', color: '#0f172a' }}>
                      <Icons.Eye />
                    </button>
                    {canEditDesignerAssets && (
                      <>
                        <FileUploadZone
                          mode="image"
                          replaceMode
                          className="file-upload-zone--hidden-picker"
                          inputRef={designerPreviewInputRef}
                          buttonLabel="Cambiar voucher de la orden"
                          onFilesAccepted={handlePreviewSelect}
                        />
                        <button type="button" className="pd-file-action" style={{ background: 'white', color: '#0f172a' }} title="Cambiar voucher de la orden" aria-label="Cambiar voucher de la orden" onClick={() => designerPreviewInputRef.current?.click()}>
                          <Icons.Edit />
                        </button>
                        <button
                          className="pd-file-action remove"
                          style={{ background: 'white' }}
                          disabled={removingPreview || Boolean(removingFileId)}
                          title={pendingPreview ? "Quitar voucher de la orden pendiente" : "Eliminar voucher de la orden"}
                          aria-label={pendingPreview ? "Quitar voucher de la orden pendiente" : "Eliminar voucher de la orden"}
                          onClick={() => {
                            if (pendingPreview) {
                              setPendingPreview(null);
                              setPendingPreviewName(null);
                              setSaveSuccess(false);
                              return;
                            }
                            handleRemovePersistedPreview();
                          }}
                        >
                          <Icons.Trash />
                        </button>
                      </>
                    )}
                  </div>
                </>
              ) : previewLoading ? (
                <DesignerVoucherSkeleton />
              ) : previewError ? (
                <>
                  <div className="pd-preview-empty pd-preview-empty-disabled" role="alert">
                    <Icons.AlertCircle />
                    <span>{previewError}</span>
                  </div>
                  {canEditDesignerAssets && (
                    <FileUploadZone
                      mode="image"
                      replaceMode
                      className="file-upload-zone--designer-voucher"
                      buttonLabel="Reemplazar voucher de la orden"
                      hint="El voucher guardado se conservará hasta que guardes el reemplazo."
                      onFilesAccepted={handlePreviewSelect}
                    />
                  )}
                </>
              ) : (
                canEditDesignerAssets ? (
                  <FileUploadZone
                    mode="image"
                    replaceMode
                    className="file-upload-zone--designer-voucher"
                    buttonLabel="Subir voucher"
                    hint={`Max. ${formatFileSize(getOrderAssetLimit(DESIGNER_PREVIEW_BUCKET))}`}
                    onFilesAccepted={handlePreviewSelect}
                  />
                ) : (
                  <div className="pd-preview-empty pd-preview-empty-disabled">
                    <Icons.Image />
                    <span>El voucher de la orden permanece disponible solo para consulta.</span>
                  </div>
                )
              )}
            </div>
          </div>
          <div className="designer-order-modal__card designer-order-modal__design-files-card" ref={designFilesRef} tabIndex={-1}>
            <div className="designer-order-modal__card-title designer-order-modal__card-title--design-files">
              <Icons.File />
              <h4>Archivos del Diseño {canEditDesignerAssets && <span className="pd-asset-requirement">(Obligatorio)</span>}</h4>
              {hasChanges && <span className="pd-pending-badge">Cambios pendientes</span>}
            </div>

            {canEditDesignerAssets && (
              <FileUploadZone
                mode="attachment"
                multiple
                buttonLabel="Agregar archivo"
                hint="Los archivos de diseño y el voucher se guardarán al hacer clic en «Guardar archivos»."
                onFilesAccepted={handleFileSelect}
              />
            )}
            {/* Contenedor de para ver todos los arhivos seleccionados */}
            {pendingFiles.length > 0 && (
              <div className="pd-files-container">
                <span className="pd-files-label">Archivos pendientes ({pendingFiles.length})</span>
                {pendingFiles.map((file, i) => {
                  const isComplete = Boolean(pendingFileLabels[i]?.trim() && pendingFileAreas[i]);
                  const actionLabel = isComplete ? "Editar" : "Detalles";
                  const actionName = `${actionLabel} detalles de ${file.name}`;
                  return <div key={i} className={missingLabelIndices.includes(i) || missingAreaIndices.includes(i) ? 'pd-file-missing' : ''}>
                    <DesignerAssetPreview
                      asset={{ file, name: file.name, type: file.type }}
                      onReview={() => setReviewAsset({ url: URL.createObjectURL(file), name: file.name, type: file.type, revoke: true })}
                    >
                      <FileCard
                        name={file.name}
                        referenceName={pendingFileLabels[i]}
                        nameTitle={String(pendingFileLabels[i] ?? "").trim() || undefined}
                        secondaryText={formatFileSize(file.size)}
                        onRemove={() => removePendingFile(i)}
                        detailText={pendingFileLabels[i] ? `Seguimiento: ${pendingFileLabels[i]}` : "Seguimiento pendiente"}
                        actions={[
                          {
                            title: `Revisar archivo ${file.name}`,
                            label: "Revisar",
                            icon: <Icons.Eye />,
                            ariaLabel: `Revisar archivo ${file.name}`,
                            onClick: () => {},
                          },
                          {
                            title: actionName,
                            label: actionLabel,
                            icon: <Icons.Edit />,
                            attention: pendingDetailsIndices.includes(i),
                            ariaLabel: actionName,
                            onClick: () => {
                              setPendingDetailsIndices(prev => prev.filter((pendingIndex) => pendingIndex !== i));
                              setFileDetailsTarget({ type: "pending", index: i, file });
                            },
                          },
                        ]}
                        removeIcon={<Icons.Trash />}
                        removeTitle={`Eliminar ${file.name}`}
                      />
                    </DesignerAssetPreview>
                  </div>;
                })}
              </div>
            )}

            {uniqueFiles.length > 0 && (
              <div className="pd-files-container" style={{ marginTop: pendingFiles.length > 0 ? '12px' : '16px' }}>
                <span className="pd-files-label">Archivos guardados ({uniqueFiles.length})</span>
                {uniqueFiles.map((file, i) => {
                  const productionFile = file.productionFile;
                  const isComplete = Boolean(productionFile?.public_label?.trim() && productionFile?.production_area_code);
                  const actionLabel = isComplete ? "Editar" : "Detalles";
                  const actionName = `Ver detalles de ${file.name}`;
                  return <DesignerAssetPreview
                    key={i}
                    asset={{ url: file.url, name: file.productionFile?.filename || file.name, type: file.productionFile?.mime_type || "" }}
                    onReview={() => setReviewAsset({ url: file.url, name: file.productionFile?.filename || file.name, type: file.productionFile?.mime_type || "" })}
                  >
                    <FileCard
                      name={file.productionFile?.filename || file.name}
                      referenceName={file.productionFile?.public_label || file.referenceName}
                      nameTitle={String(file.productionFile?.public_label || file.referenceName || "").trim() || undefined}
                      url={file.url}
                      hideDownload
                      secondaryText={
                        canEditDesignerAssets && !file.productionFile
                          ? "Este archivo histórico no se puede eliminar desde Diseño."
                          : undefined
                      }
                      detailText={file.productionFile?.public_label ? `Seguimiento: ${file.productionFile.public_label}` : "Seguimiento pendiente"}
                      actions={[
                        {
                          title: `Revisar archivo ${file.name}`,
                          label: "Revisar",
                          icon: <Icons.Eye />,
                          ariaLabel: `Revisar archivo ${file.name}`,
                          onClick: () => {},
                        },
                        ...(canEditDesignerAssets && file.productionFile ? [{
                          title: actionName,
                          label: actionLabel,
                          icon: <Icons.Edit />,
                          ariaLabel: actionName,
                          onClick: () => setFileDetailsTarget({ type: "saved", file }),
                        }, {
                          title: removingFileId === file.productionFile.id ? "Eliminando archivo" : "Eliminar archivo",
                          disabled: Boolean(removingFileId),
                          onClick: () => handleRemovePersistedFile(file),
                          icon: removingFileId === file.productionFile.id ? <Icons.Clock /> : <Icons.Trash />,
                          label: removingFileId === file.productionFile.id ? "Eliminando…" : undefined,
                        }] : []),
                      ]}
                    />
                  </DesignerAssetPreview>;
                })}
              </div>
            )}
          </div>




          </div>
          
          {/* <div className="pd-status-bar">
            <div className="pd-status-item">
              <span className="pd-status-label">Estado</span>
              <StatusBadge status={order.status} className="pd-badge" order={order} />
            </div>
          </div> */}
        </div>
      <ProductionFileDetailsModal
        open={Boolean(fileDetailsTarget)}
        designerMode
        fileName={fileDetailsTarget?.file?.name}
        fileKey={fileDetailsTarget?.type === "pending"
          ? `pending-${fileDetailsTarget.index}-${fileDetailsTarget.file?.name || ""}`
          : `saved-${fileDetailsTarget?.file?.productionFile?.id || ""}`}
        value={selectedFileDetails}
        catalog={activeProductionCatalog}
        saving={fileDetailsSaving}
        orderId={order.id}
        onClose={() => setFileDetailsTarget(null)}
        onSave={handleSaveFileDetails}
      />
    </section>
    {reviewAsset && (
      <DesignerAssetReviewDrawer
        key={reviewAsset.url}
        asset={reviewAsset}
        onClose={() => setReviewAsset(null)}
      />
    )}
    </Modal>
  );
}

export default function PageDesigner() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const notificationOrderId = searchParams.get("orderId");
  const { user: authUser, signOut } = useAuth();
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [sellerNames, setSellerNames] = useState({});
  const [loading, setLoading] = useState(true);
  const [ordersLoadError, setOrdersLoadError] = useState("");
  const [notificationOrderError, setNotificationOrderError] = useState("");
  const [activeTab] = useState("dashboard");
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterClient, setFilterClient] = useState("all");
  const [filterArchive, setFilterArchive] = useState("all");
  const [clients, setClients] = useState([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [productionCatalog, setProductionCatalog] = useState({ materials: {}, terminations: {} });
  const [showCreate, setShowCreate] = useState(false);
  const [showNewClientModal, setShowNewClientModal] = useState(false);
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [materialName, setMaterialName] = useState("");
  const [materialAreaCode, setMaterialAreaCode] = useState("");
  const [materialAreas, setMaterialAreas] = useState([]);
  const [materialAreasLoading, setMaterialAreasLoading] = useState(false);
  const [materialError, setMaterialError] = useState("");
  const [materialSaving, setMaterialSaving] = useState(false);
  const [materialInsertedAwaitingRefresh, setMaterialInsertedAwaitingRefresh] = useState(null);
  const [clientToSelectInOrderForm, setClientToSelectInOrderForm] = useState(null);
  const [viewMode, setViewMode] = useState("cards");
  const [page, setPage] = useState(1);
  const [cardGridColumns, setCardGridColumns] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [pendingFilesNavigationOrderId, setPendingFilesNavigationOrderId] = useState(null);
  const [editingOrder, setEditingOrder] = useState(null);
  const [productionOrder, setProductionOrder] = useState(null);
  const [productionSaving, setProductionSaving] = useState(false);
  const [editedOrders, setEditedOrders] = useState(() => {
    try {
      const saved = localStorage.getItem(EDITED_ORDERS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch { return {}; }
  });
  const [orderFiles, setOrderFiles] = useState({});
  const [orderPreviews, setOrderPreviews] = useState({});
  const notif = useNotifications(user?.id);
  const orderReviews = useOrderEventReviews(user?.id);
  const orderReturns = useOrderReturnHandoffs(user?.id);
  const newOrderAssignments = useNewOrderAssignments(user?.id, "design");
  const pendingOrderReviews = orderReviews.pendingByOrder;
  const pendingNewAssignments = newOrderAssignments.pendingByOrder;
  const [sendingToQuotation, setSendingToQuotation] = useState(null);
  const [returningToCashier, setReturningToCashier] = useState(null);
  const [returningToCashierLoading, setReturningToCashierLoading] = useState(false);
  const [returningToSales, setReturningToSales] = useState(null);
  const [returningToSalesLoading, setReturningToSalesLoading] = useState(false);
  const [originalQuoterId, setOriginalQuoterId] = useState(null);
  const [quotationSending, setQuotationSending] = useState(false);
  const [archivingOrder, setArchivingOrder] = useState(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  
  const userRef = useRef(null);
  const previousOrdersRef = useRef({});
  const mainScrollRef = useRef(null);
  const detailScrollPositionRef = useRef(0);
  const focusedOrderIdRef = useRef(null);
  const designerCatalogRequestRef = useRef(null);
  const designerCatalogsLoadedRef = useRef(false);
  const designerCatalogUserIdRef = useRef(null);
  const ordersRef = useRef([]);
  const cardGridRef = useRef(null);
  const previousCardGridColumnsRef = useRef(1);
  const ordersInitializedRef = useRef(false);
  const detailRequestRef = useRef(0);

  const loadDesignerCatalogs = useCallback(async ({ force = false } = {}) => {
    const currentUserId = userRef.current?.id || null;
    if (designerCatalogUserIdRef.current !== currentUserId) {
      designerCatalogUserIdRef.current = currentUserId;
      designerCatalogsLoadedRef.current = false;
      designerCatalogRequestRef.current = null;
    }
    if (designerCatalogRequestRef.current) {
      const existingResult = await designerCatalogRequestRef.current;
      if (!force) return existingResult;
    }
    if (designerCatalogsLoadedRef.current && !force) return true;

    setClientsLoading(true);
    const request = (async () => {
      const [materialsResult, terminationsResult, loadedClients] = await Promise.all([
        supabase.from("materials").select("name,production_area_code").not("production_area_code", "is", null).order("name"),
        supabase.from("production_terminations").select("name,production_area_code").order("name"),
        loadClients(supabase),
      ]);
      if (materialsResult.error || terminationsResult.error) throw materialsResult.error || terminationsResult.error;
      setProductionCatalog(buildProductionCatalogs(materialsResult.data || [], terminationsResult.data || []));
      setClients(loadedClients);
      designerCatalogsLoadedRef.current = true;
      return true;
    })();
    designerCatalogRequestRef.current = request;
    try {
      return await request;
    } catch (error) {
      designerCatalogsLoadedRef.current = false;
      console.warn("No se pudieron cargar los datos de creación de Diseño:", error?.message || error);
      return false;
    } finally {
      if (designerCatalogRequestRef.current === request) designerCatalogRequestRef.current = null;
      setClientsLoading(false);
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    if (!userRef.current) return;
    const isInitialLoad = !ordersInitializedRef.current;
    if (isInitialLoad) {
      setLoading(true);
      setOrdersLoadError("");
    }

    try {
      const { data, error } = await supabase
        .from("orders")
        .select(DESIGNER_ORDER_SELECT)
        .eq("designer_id", userRef.current.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      if (!data) throw new Error("No se recibió la lista de órdenes.");

      const previousOrders = previousOrdersRef.current;
      if (!ordersInitializedRef.current) {
        setEditedOrders((previous) => {
          let changed = false;
          const next = { ...previous };
          data.forEach((order) => {
            if (order.updated_by === userRef.current?.id && next[order.id]) {
              delete next[order.id];
              changed = true;
            }
          });
          return changed ? next : previous;
        });
        ordersInitializedRef.current = true;
      } else {
        const currentDesignerId = userRef.current?.id;
        setEditedOrders((previous) => {
          let changed = false;
          const next = { ...previous };
          data.forEach((order) => {
            if (order.updated_by === currentDesignerId && next[order.id]) {
              delete next[order.id];
              changed = true;
            } else if (shouldMarkDesignerOrderEdited(previousOrders[order.id], order, currentDesignerId)) {
              next[order.id] = Date.now();
              changed = true;
            }
          });
          return changed ? next : previous;
        });
      }

      const nextOrdersById = {};
      data.forEach((order) => {
        nextOrdersById[order.id] = order;
      });
      previousOrdersRef.current = nextOrdersById;
      ordersRef.current = data;
      applyOrdersSnapshot({ orders: data, setOrders, setSelectedOrder });
      setOrdersLoadError("");
    } catch (error) {
      if (!ordersInitializedRef.current) {
        setOrdersLoadError(error?.message || "No se pudieron cargar las órdenes.");
      } else {
        console.warn("No se pudieron actualizar las órdenes de Diseño:", error?.message || error);
      }
    } finally {
      if (isInitialLoad) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    void fetchOrders();
  }, [fetchOrders, user?.id]);

  useOrdersRealtimeSync({ userId: user?.id, scope: "designer", refreshOrders: fetchOrders });

  useEffect(() => {
    if (!user?.id) return;
    void loadDesignerCatalogs();
  }, [loadDesignerCatalogs, user?.id]);

  useEffect(() => {
    const nextFiles = {};
    const nextPreviews = {};
    orders.forEach((order) => {
      nextFiles[order.id] = getDesignerFilesFromOrder(order);
      const preview = getPreviewImage(order);
      if (preview) nextPreviews[order.id] = preview;
    });
    setOrderFiles(nextFiles);
    setOrderPreviews(nextPreviews);
  }, [orders]);

  const sellerIdsKey = useMemo(() => (
    [...new Set(orders.flatMap((order) => [order.seller_id, order.created_by]).filter(Boolean))]
      .sort()
      .join("|")
  ), [orders]);

  useEffect(() => {
    let cancelled = false;
    const sellerIds = sellerIdsKey ? sellerIdsKey.split("|") : [];

    if (sellerIds.length === 0) {
      setSellerNames({});
      return () => { cancelled = true; };
    }

    supabase
      .from("profiles")
      .select("id, name")
      .in("id", sellerIds)
      .then(({ data, error }) => {
        if (cancelled) return;
        setSellerNames(error ? {} : (data || []).reduce((names, profile) => {
          if (profile?.id && profile?.name) names[profile.id] = profile.name;
          return names;
        }, {}));
      })
      .catch(() => {
        if (!cancelled) setSellerNames({});
      });

    return () => { cancelled = true; };
  }, [sellerIdsKey]);

  const handleClientSearch = useCallback(async (query) => {
    const results = await searchClients(supabase, query);
    setClients((previous) => {
      const byId = new Map(previous.map((client) => [client.id, client]));
      results.forEach((client) => byId.set(client.id, client));
      return [...byId.values()].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    });
    return results;
  }, []);

  const handleNewClientCreated = async (newClient, options = {}) => {
    setClients((previous) => {
      const exists = previous.some((client) => client.id === newClient.id);
      return exists
        ? previous
        : [...previous, newClient].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    });
    if (showCreate) setClientToSelectInOrderForm(newClient);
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

  const openMaterialModal = async () => {
    setShowMaterialModal(true);
    setMaterialError("");
    if (materialInsertedAwaitingRefresh) {
      setMaterialName(materialInsertedAwaitingRefresh.name);
      setMaterialAreaCode(materialInsertedAwaitingRefresh.areaCode);
    } else {
      setMaterialName("");
      setMaterialAreaCode("");
    }
    setMaterialAreasLoading(true);
    try {
      const { data, error } = await supabase
        .from("production_areas").select("code,label").eq("is_active", true).order("label");
      if (error) throw error;
      setMaterialAreas(Array.isArray(data) ? data : []);
    } catch (error) {
      setMaterialAreas([]);
      setMaterialError(error?.message || "No se pudieron cargar las áreas de producción.");
    } finally {
      setMaterialAreasLoading(false);
    }
  };

  const closeMaterialModal = () => {
    if (materialSaving) return;
    setShowMaterialModal(false);
    setMaterialError("");
    if (!materialInsertedAwaitingRefresh) {
      setMaterialName("");
      setMaterialAreaCode("");
    }
  };

  const handleSaveMaterial = async () => {
    if (materialSaving) return;
    const normalizedName = materialInsertedAwaitingRefresh?.name || materialName.trim();
    const activeArea = materialInsertedAwaitingRefresh
      ? { code: materialInsertedAwaitingRefresh.areaCode }
      : materialAreas.find((area) => area.code === materialAreaCode);
    if (normalizedName.length < 2) {
      setMaterialError("El nombre del material debe tener al menos 2 caracteres.");
      return;
    }
    if (!activeArea) {
      setMaterialError("Selecciona un área de producción activa.");
      return;
    }

    setMaterialSaving(true);
    setMaterialError("");
    try {
      if (!materialInsertedAwaitingRefresh) {
        const { error } = await supabase.from("materials").insert({
          name: normalizedName,
          production_area_code: activeArea.code,
        });
        if (error) {
          if (error.code === "23505") throw new Error("Ya existe un material con ese nombre en esta área.");
          if (error.code === "42501") throw new Error("No tienes permiso para crear materiales.");
          throw new Error("No se pudo guardar el material. Revisa tu conexión e inténtalo de nuevo.");
        }
        setMaterialInsertedAwaitingRefresh({ name: normalizedName, areaCode: activeArea.code });
      }

      const catalogsLoaded = await loadDesignerCatalogs({ force: true });
      if (!catalogsLoaded) {
        setMaterialError("El material ya se guardó, pero no se pudo actualizar el catálogo. Inténtalo de nuevo.");
        return;
      }

      setMaterialInsertedAwaitingRefresh(null);
      setShowMaterialModal(false);
      setMaterialName("");
      setMaterialAreaCode("");
      notif.showActionNotification({
        type: "info",
        title: "Material creado",
        message: `El material "${normalizedName}" se agregó correctamente.`,
        metadata: { variant: "success", event_kind: "material_created", material_name: normalizedName },
      });
    } catch (error) {
      setMaterialError(error?.message || "No se pudo completar la operación por un problema de conexión.");
    } finally {
      setMaterialSaving(false);
    }
  };

  useEffect(() => {
    localStorage.setItem(EDITED_ORDERS_STORAGE_KEY, JSON.stringify(editedOrders));
  }, [editedOrders]);

  const pendingReviewForDesigner = selectedOrder
    ? pendingOrderReviews[selectedOrder.id] || null
    : null;

  useEffect(() => {
    const mainNode = mainScrollRef.current;
    if (!mainNode) return;

    const resetHorizontalScroll = () => {
      mainNode.scrollLeft = 0;
    };

    resetHorizontalScroll();
    const frameId = window.requestAnimationFrame(resetHorizontalScroll);

    return () => window.cancelAnimationFrame(frameId);
  }, [activeTab]);

  const handleReturnToOrderList = useCallback(() => {
    detailRequestRef.current += 1;
    setSelectedOrder(null);
    window.requestAnimationFrame(() => {
      const scrollContainer = mainScrollRef.current;
      if (!scrollContainer) return;
      scrollContainer.scrollTop = detailScrollPositionRef.current;
      const orderAction = [...scrollContainer.querySelectorAll("[data-designer-order-open]")]
        .find((action) => action.dataset.designerOrderOpen === focusedOrderIdRef.current && !action.disabled);
      if (orderAction) {
        orderAction.focus({ preventScroll: true });
        return;
      }

      const fallback = scrollContainer.querySelector("[data-designer-orders-heading]");
      if (!fallback) return;
      fallback.scrollIntoView({ block: "nearest" });
      fallback.focus({ preventScroll: true });
    });
  }, []);

  const handleViewOrder = useCallback((order, { focusDesignFiles = false } = {}) => {
    setPendingFilesNavigationOrderId(focusDesignFiles ? order.id : null);
    setEditedOrders(prev => {
      if (!prev[order.id]) return prev;
      const next = { ...prev };
      delete next[order.id];
      return next;
    });

    detailScrollPositionRef.current = mainScrollRef.current?.scrollTop || 0;
    focusedOrderIdRef.current = order.id;
    const requestId = ++detailRequestRef.current;
    setSelectedOrder(order);
    if (pendingNewAssignments[order.id]) {
      void newOrderAssignments.acknowledgeOrder(order.id);
    }
    void supabase
      .from("orders")
      .select(DESIGNER_ORDER_SELECT)
      .eq("id", order.id)
      .eq("designer_id", userRef.current?.id)
      .single()
      .then(({ data, error }) => {
        if (requestId !== detailRequestRef.current || error || !data) {
          if (error) console.warn("No se pudo actualizar el detalle de la orden:", error.message || error);
          return;
        }
        setSelectedOrder((current) => current?.id === order.id ? data : current);
      })
      .catch((error) => console.warn("No se pudo actualizar el detalle de la orden:", error?.message || error));
  }, [newOrderAssignments, pendingNewAssignments]);

  useEffect(() => {
    if (!notificationOrderId || !user?.id || loading || ordersLoadError) return;

    const order = orders.find((candidate) => (
      candidate.id === notificationOrderId && candidate.designer_id === user.id
    ));
    if (order) {
      setNotificationOrderError("");
      handleViewOrder(order);
    } else {
      setNotificationOrderError("No se pudo abrir la orden desde el aviso. Revisa tus órdenes y el centro de notificaciones.");
    }

    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("orderId");
      return next;
    }, { replace: true });
  }, [handleViewOrder, loading, notificationOrderId, orders, ordersLoadError, setSearchParams, user?.id]);

  const handleOpenProductionAssignment = useCallback((order) => {
    if (!order?.id || productionSaving) return;
    setProductionOrder(order);
  }, [productionSaving]);

  const handleConfirmProductionAssignment = useCallback(async (assignments) => {
    if (!productionOrder?.id || productionSaving) return;
    setProductionSaving(true);
    const { data: updatedOrder, error } = await supabase.rpc("send_order_to_production", {
      p_order_id: productionOrder.id,
      p_area_assignments: assignments,
    });
    setProductionSaving(false);
    if (error || !updatedOrder) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al enviar",
        orderTitle: productionOrder.client_name || `Orden #${productionOrder.id.slice(0, 8).toUpperCase()}`,
        message: error?.message || "No se pudo enviar la orden a Producción.",
      });
      return;
    }
    const nextOrder = { ...productionOrder, ...updatedOrder };
    setOrders((previous) => previous.map((item) => item.id === nextOrder.id ? { ...item, ...nextOrder } : item));
    setSelectedOrder((current) => current?.id === nextOrder.id ? nextOrder : current);
    setProductionOrder(null);
    await fetchOrders();
  }, [fetchOrders, notif, productionOrder, productionSaving]);

  const isInteractiveOrderRowTarget = (target) => Boolean(
    target?.closest?.("button, a, input, select, textarea, [data-row-action]")
  );

  const handleDesignerOrderRowClick = useCallback((event, order) => {
    if (isInteractiveOrderRowTarget(event.target)) return;
    handleViewOrder(order);
  }, [handleViewOrder]);

  const handleDesignerOrderRowKeyDown = useCallback((event, order) => {
    if (!["Enter", " "].includes(event.key)) return;
    if (isInteractiveOrderRowTarget(event.target)) return;
    event.preventDefault();
    handleViewOrder(order);
  }, [handleViewOrder]);

  useEffect(() => {
    const nextUser = authUser || null;
    const previousUserId = userRef.current?.id;
    setUser(nextUser);
    userRef.current = nextUser;
    if (previousUserId && previousUserId !== nextUser?.id) {
      detailRequestRef.current += 1;
      previousOrdersRef.current = {};
      ordersInitializedRef.current = false;
      ordersRef.current = [];
      setOrders([]);
      setClients([]);
      setProductionCatalog({ materials: {}, terminations: {} });
      setSelectedOrder(null);
      setLoading(Boolean(nextUser?.id));
      setOrdersLoadError("");
    }
  }, [authUser]);

  useEffect(() => {
    return () => {

    };
  }, []);

  const isNewOrder = (order) => Boolean(pendingNewAssignments[order.id]);

  const getEditLabel = (order) => {
    if (editedOrders[order.id] && !pendingOrderReviews[order.id]) return "Editada";
    return null;
  };

  const _canArchiveDesignerOrder = (order) => (
    canArchiveOrder(order, ARCHIVE_MODULES.DESIGNER, user?.id)
  );

  const displayName =
    user?.user_metadata?.display_name ||
    user?.displayName ||
    user?.email?.split("@")[0] ||
    "Disenador";

  const todayLabel = new Date().toLocaleDateString("es-DO", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const activeDesignerOrders = orders.filter((order) => (
    !order.is_archived_designer &&
    !isOrderStatusIn(order.status, [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_COMPLETED])
  ));
  const activeOrdersCount = activeDesignerOrders.length;
  const allOrdersCount = orders.length;
  const activeOrdersCountTab = activeDesignerOrders.length;
  const archivedOrdersCount = useMemo(() => orders.filter((order) => order.is_archived_designer).length, [orders]);
  const cancelledOrdersCount = useMemo(() => orders.filter((order) => isOrderStatus(order.status, ORDER_STATUS.CANCELLED)).length, [orders]);
  const returnedOrdersCount = useMemo(() => orders.filter((order) => isReturnedOrder(order)).length, [orders]);
  const initialOrdersPending = loading && !ordersInitializedRef.current;
  const initialOrdersFailed = Boolean(ordersLoadError && !ordersInitializedRef.current);

  const metrics = [
    { label: "Órdenes activas", value: initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-metric" /> : initialOrdersFailed ? "—" : activeOrdersCount, sub: "Asignadas a tu bandeja", accentIdx: 0, icon: <Icons.Orders /> },
    { label: "En caja", value: initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-metric" /> : initialOrdersFailed ? "—" : orders.filter((order) => isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)).length, sub: "Listas para seguir flujo", accentIdx: 1, icon: <Icons.Send /> },
    { label: "Devueltas", value: initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-metric" /> : initialOrdersFailed ? "—" : returnedOrdersCount, sub: "Requieren corrección", accentIdx: 2, icon: <Icons.ArrowLeft /> },
    { label: "En producción", value: initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-metric" /> : initialOrdersFailed ? "—" : orders.filter((order) => isOrderStatus(order.status, ORDER_STATUS.IN_PRODUCTION)).length, sub: "Siendo producidas", accentIdx: 3, icon: <Icons.Package /> },
  ];
  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      const searchableValues = [order.client_name, order.description, order.id, order.material];
      const matchesSearch = !query || searchableValues.some((value) => String(value || "").toLowerCase().includes(query));
      const matchesType = filterType === "all" || (filterType === "911" ? order.order_type === "orden 911" : order.order_type !== "orden 911");
      const matchesStatus = filterStatus === "all" || isOrderStatus(order.status, filterStatus);
      const matchesClient = orderMatchesClientFilter(order, filterClient);
      const matchesArchive = filterArchive === "all" ||
        (filterArchive === "active" && !order.is_archived_designer) ||
        (filterArchive === "archived" && order.is_archived_designer) ||
        (filterArchive === "cancelled" && isOrderStatus(order.status, ORDER_STATUS.CANCELLED)) ||
        (filterArchive === "returned" && isReturnedOrder(order));
      return matchesSearch && matchesType && matchesStatus && matchesClient && matchesArchive;
    });
  }, [filterArchive, filterClient, filterStatus, filterType, orders, search]);
  const cardPage = useMemo(
    () => getDesignerCardPage(filteredOrders, page, cardGridColumns),
    [cardGridColumns, filteredOrders, page],
  );
  const tableTotalPages = Math.ceil(filteredOrders.length / PER_PAGE) || 1;
  const totalPages = viewMode === "cards" ? cardPage.totalPages : tableTotalPages;
  const safePage = viewMode === "cards" ? cardPage.page : Math.min(page, tableTotalPages);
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
  }, [initialOrdersFailed, initialOrdersPending, selectedOrder, viewMode]);
  useEffect(() => {
    if (previousCardGridColumnsRef.current === cardGridColumns) return;
    previousCardGridColumnsRef.current = cardGridColumns;
    setPage((currentPage) => currentPage > cardPage.totalPages ? cardPage.totalPages : currentPage);
  }, [cardGridColumns, cardPage.totalPages]);

  const refreshOrderFromDB = async (orderId) => {
    const requestId = ++detailRequestRef.current;
    const { data, error } = await supabase.from("orders").select(DESIGNER_ORDER_SELECT)
      .eq("id", orderId).eq("designer_id", userRef.current?.id).single();
    if (requestId !== detailRequestRef.current) return;
    if (data) {
      setOrders(prev => prev.map(o => o.id === orderId ? data : o));
      setSelectedOrder(data);
    }
    if (error) console.warn("No se pudo actualizar el detalle de la orden:", error.message || error);
    return data || null;
  };

  const handleSaveDesignerFullOrder = async (orderId) => {
    const { data, error } = await supabase.from("orders").select(DESIGNER_ORDER_SELECT)
      .eq("id", orderId).eq("designer_id", userRef.current?.id).single();
    if (data) {
      setOrders((previous) => previous.map((order) => order.id === orderId ? data : order));
      if (selectedOrder?.id === orderId) setSelectedOrder(data);
    }
    if (error) console.warn("No se pudo actualizar la orden editada:", error.message || error);
    await fetchOrders();
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/");
  };

  const handleOpenSendToQuotation = (order) => {
    const wasReturned = isReturnedOrder(order);
    const originalQuoterId = wasReturned ? (order.quote_id || "") : null;
    setSendingToQuotation(order);
    if (wasReturned && originalQuoterId) {
      setOriginalQuoterId(originalQuoterId);
    }
  };

  const handleOpenArchiveOrder = (order) => {
    if (!canArchiveOrder(order, ARCHIVE_MODULES.DESIGNER, user?.id)) return;
    setArchivingOrder(order);
  };

  const handleConfirmArchiveDesignerOrder = async () => {
    if (!archivingOrder) return;
    setArchiveLoading(true);
    const { error } = await archiveOrder(archivingOrder, ARCHIVE_MODULES.DESIGNER);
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
    setOrders(prev => prev.map(order => (
      order.id === archivingOrder.id
        ? { ...order, is_archived_designer: true }
        : order
    )));
    if (selectedOrder?.id === archivingOrder.id) {
      setSelectedOrder(prev => prev ? { ...prev, is_archived_designer: true } : prev);
    }
    setArchivingOrder(null);
    await fetchOrders();
  };

  const handleConfirmSendToQuotation = async (quoteUserId) => {
    if (!sendingToQuotation) return;

    setQuotationSending(true);

    const { error: updateError } = await supabase.rpc("designer_send_order_to_quote", {
      p_order_id: sendingToQuotation.id,
      p_quote_id: quoteUserId,
    });

    setQuotationSending(false);

    if (updateError) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al enviar",
        orderTitle: sendingToQuotation.client_name || sendingToQuotation.description || `Orden #${sendingToQuotation.id?.slice(0, 8).toUpperCase()}`,
        message: "No se pudo enviar la orden a caja. Verifica la asignación o el estado.",
      });
      return;
    }

    const updatedOrder = {
      ...sendingToQuotation,
      status: ORDER_STATUS.IN_QUOTE,
      return_reason: null,
      returned_to_designer_at: null,
    };

    setOrders(prev => prev.map(order => (
      order.id === sendingToQuotation.id
        ? { ...order, status: ORDER_STATUS.IN_QUOTE, return_reason: null, returned_to_designer_at: null }
        : order
    )));
    setSelectedOrder(updatedOrder);
    setSendingToQuotation(null);
    await fetchOrders();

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
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al regresar",
        orderTitle: selectedOrder?.client_name || "Orden",
        message: error.message || "No se pudo regresar la orden a Caja.",
      });
      return;
    }
    const orderId = returningToCashier.order_id;
    setReturningToCashier(null);
    await Promise.all([refreshOrderFromDB(orderId), orderReturns.refresh(), fetchOrders()]);
  };

  const handleReturnToSales = async (reason) => {
    if (!returningToSales || returningToSalesLoading) return;
    if (returningToSales.created_by === user?.id) {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Acción no disponible",
        orderTitle: returningToSales.client_name || "Orden",
        message: "Las órdenes creadas por Diseño no pueden devolverse a Ventas.",
      });
      setReturningToSales(null);
      return;
    }
    setReturningToSalesLoading(true);
    const { data, error } = await supabase.rpc("designer_return_order_to_sales", {
      p_order_id: returningToSales.id,
      p_reason: reason,
      p_expected_updated_at: returningToSales.updated_at,
    });
    setReturningToSalesLoading(false);
    if (error || !data) {
      notif.showActionNotification({ type: "order_cancelled", label: "Error al devolver", orderTitle: returningToSales.client_name || "Orden", message: error?.message || "No se pudo devolver la orden a Ventas." });
      return;
    }
    setReturningToSales(null);
    setSelectedOrder(null);
    await Promise.all([fetchOrders(), notif.refresh({ showNewToasts: true })]);
  };

  const pageTitle = activeTab === "dashboard"
    ? "Diseñador"
    : activeTab === "profile"
      ? "Mi Perfil" 
        : "Gestión de órdenes";

  const clearDesignerFilters = () => {
    setSearch("");
    setFilterType("all");
    setFilterStatus("all");
    setFilterClient("all");
    setFilterArchive("all");
    setPage(1);
  };
  const hasDesignerActiveFilters = Boolean(
    search.trim() || filterType !== "all" || filterStatus !== "all" || filterClient !== "all" || filterArchive !== "all"
  );

  return (
    // Main container for the designer page
    <div className="pd-root">
      {/* Main content */}
      <div className="pd-main-wrap" ref={mainScrollRef}>
        <header className="pd-topbar">
          <div className="pd-topbar-left">
            <div className="pd-header-title-group">
              {/* Logo */}
              <img src={Logo} alt="Logo NeonPrint" className="pd-header-logo" />
              <div>
                <div className="pd-page-title">{pageTitle} — {displayName}</div>
                <div className="pd-page-date">{todayLabel}</div>
              </div>
            </div>
          </div>

          {/* Right side of the top bar */}
          <div className="pd-topbar-right">
            {/* Button for creating new orders */}
            <button
              className="ps-topbar-new-btn"
              type="button"
              onClick={() => setShowCreate(true)}
              aria-label="Nueva orden"
            >
              <div className="ps-topbar-new-inner"><Icons.Plus /> Nueva Orden</div>
              <div className="ps-topbar-new-stripe" />
            </button>
            {/* Button for creating new clients */}
            <button
              className="pd-topbar-catalog-btn"
              type="button"
              onClick={() => setShowNewClientModal(true)}
              aria-label="Nuevo cliente"
            >
              <Icons.User />
            </button>
            {/* Button for creating materials */}
            <button
              className="pd-topbar-catalog-btn"
              type="button"
              onClick={openMaterialModal}
              aria-label="Crear materiales"
            >
              <Icons.Package />
            </button>
            <button className="ps-icon-btn" onClick={fetchOrders} title="Recargar" aria-label="Recargar">
              <Icons.Refresh />
            </button>

            {/* Notificaciones */}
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
            />
            {/* Botón de cerrar sesión en header */}
            <button
              className="ps-icon-btn pd-logout-btn"
              type="button"
              onClick={handleLogout}
              aria-label="Cerrar sesión"
            >
              <Icons.Logout />
            </button>
          </div>
        </header>
        {/* Main content container */}
        <main className="pd-main-content">
          {notificationOrderError && (
            <div className="pd-alert pd-alert-error" role="alert">
              {notificationOrderError}
            </div>
          )}
          {activeTab === "dashboard" && (
            <>
            {selectedOrder && (
              <OrderDetailModal
                open
                onClose={handleReturnToOrderList}
                order={selectedOrder}
                focusDesignFilesOnOpen={pendingFilesNavigationOrderId === selectedOrder.id}
                onDesignFilesNavigationConsumed={setPendingFilesNavigationOrderId}
                designerFiles={orderFiles[selectedOrder.id] || []}
                designerPreview={orderPreviews[selectedOrder.id] || null}
                productionCatalog={productionCatalog}
                loadProductionCatalogs={loadDesignerCatalogs}
                onSendToQuotation={handleOpenSendToQuotation}
                quotationSending={quotationSending}
                onRefresh={() => refreshOrderFromDB(selectedOrder.id)}
                pendingReview={pendingReviewForDesigner}
                onAcknowledgeReview={pendingReviewForDesigner ? () => orderReviews.acknowledgeOrder(selectedOrder.id) : undefined}
                reviewAcknowledging={orderReviews.acknowledgingOrderId === selectedOrder.id}
                reviewError={orderReviews.acknowledgeError}
                currentUserId={user?.id}
                returnHandoff={orderReturns.incomingByOrder[selectedOrder.id] || null}
                returnHistory={orderReturns.historyByOrder[selectedOrder.id] || []}
                onReturnToCashier={setReturningToCashier}
                onOpenProductionAssignment={handleOpenProductionAssignment}
                productionActionLoading={productionSaving}
              />
            )}
              <div className="pd-metrics" aria-busy={initialOrdersPending}>
                {initialOrdersPending && <span className="pd-sr-only" role="status" aria-live="polite">Cargando métricas de órdenes...</span>}
                {metrics.map((m, i) => (
                  <MetricCard key={i} {...m} />
                ))}
              </div>
              


            <section className="pq-section pd-dashboard-orders">
              <div className="pp-filters">
                <div className="pd-filter-toolbar-row">
                  <label className="pp-filter-control pp-filter-search">
                    <Icons.Search />
                    <input
                      type="search"
                      placeholder="Buscar por cliente, ID o descripción..."
                      value={search}
                      onChange={e => { setSearch(e.target.value); setPage(1); }}
                    />
                    {search && (
                      <button type="button" onClick={() => { setSearch(""); setPage(1); }} aria-label="Limpiar búsqueda">
                        <Icons.X />
                      </button>
                    )}
                  </label>
                  <span className="pp-filters-count"><Icons.Clipboard /> {filteredOrders.length} resultado{filteredOrders.length !== 1 ? "s" : ""}</span>
                  {hasDesignerActiveFilters && (
                    <button type="button" className="pd-clear-filters" onClick={clearDesignerFilters}>
                      Limpiar filtros
                    </button>
                  )}
                </div>

                <div className="pd-filter-switch-row">
                  <div className="pp-workbench-tabs" role="group" aria-label="Categorías de órdenes">
                  <button type="button" className={filterArchive === "all" ? "active" : ""} onClick={() => { setFilterArchive("all"); setPage(1); }} aria-pressed={filterArchive === "all"}>
                    <Icons.Clipboard /><span>Todas</span>
                    <strong>{initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-counter" /> : initialOrdersFailed ? "—" : allOrdersCount}</strong>
                  </button>
                  <button type="button" className={filterArchive === "active" ? "active" : ""} onClick={() => { setFilterArchive("active"); setPage(1); }} aria-pressed={filterArchive === "active"}>
                    <Icons.Package /><span>Activas</span>
                    <strong>{initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-counter" /> : initialOrdersFailed ? "—" : activeOrdersCountTab}</strong>
                  </button>
                  <button type="button" className={filterArchive === "archived" ? "active" : ""} onClick={() => { setFilterArchive("archived"); setPage(1); }} aria-pressed={filterArchive === "archived"}>
                    <Icons.Archive /><span>Archivadas</span>
                    <strong>{initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-counter" /> : initialOrdersFailed ? "—" : archivedOrdersCount}</strong>
                  </button>
                  <button type="button" className={filterArchive === "cancelled" ? "active" : ""} onClick={() => { setFilterArchive("cancelled"); setPage(1); }} aria-pressed={filterArchive === "cancelled"}>
                    <Icons.Trash /><span>Canceladas</span>
                    <strong>{initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-counter" /> : initialOrdersFailed ? "—" : cancelledOrdersCount}</strong>
                  </button>
                  <button type="button" className={filterArchive === "returned" ? "active" : ""} onClick={() => { setFilterArchive("returned"); setPage(1); }} aria-pressed={filterArchive === "returned"}>
                    <Icons.ArrowLeft /><span>Devueltas</span>
                    <strong>{initialOrdersPending ? <DesignerSkeletonLine className="pd-skeleton-counter" /> : initialOrdersFailed ? "—" : returnedOrdersCount}</strong>
                  </button>
                  <DesignerOrderTypeFilter value={filterType} onChange={v => { setFilterType(v); setPage(1); }} />
                  <DesignerQuickFilter
                    prefix="Estado"
                    heading="Estado de la orden"
                    options={[
                      { value: "all", label: "Todos los estados", triggerLabel: "Todos" },
                      { value: ORDER_STATUS.IN_DESIGN, label: "En Diseño", triggerLabel: "Diseño" },
                      { value: ORDER_STATUS.IN_QUOTE, label: "Caja" },
                      { value: ORDER_STATUS.IN_PRODUCTION, label: "Producción" },
                      { value: ORDER_STATUS.IN_COMPLETED, label: "Completada" },
                    ]}
                    value={filterStatus}
                    onChange={v => { setFilterStatus(v); setPage(1); }}
                  />
                  <DesignerQuickFilter
                    prefix="Cliente"
                    heading="Filtrar por cliente"
                    description="Selecciona un cliente registrado"
                    icon={Icons.Users}
                    options={[
                      { value: "all", label: "Todos los clientes", triggerLabel: "Todos" },
                      ...clients.map(c => ({ value: c.id, label: c.name })),
                    ]}
                    value={filterClient}
                    onChange={v => { setFilterClient(v); setPage(1); }}
                    scrollable
                  />
                  </div>
                </div>
              </div>

              <div className={`pp-workbench-panel${viewMode === "cards" ? " pd-workbench-panel--cards" : ""}`}>
                <div className="pp-workbench-heading">
                  <div>
                    <span className="pp-workbench-kicker">Bandeja de trabajo</span>
                    <h3 data-designer-orders-heading tabIndex={-1}>{filterArchive === "all" ? "Todas las órdenes" : filterArchive === "archived" ? "Órdenes archivadas" : filterArchive === "cancelled" ? "Órdenes canceladas" : filterArchive === "returned" ? "Órdenes devueltas" : "Órdenes activas"}</h3>
                  </div>
                  <div className="pp-workbench-tools">
                    <div className="pp-workbench-view-toggle" aria-label="Modo de vista">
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
              <div className="pp-workbench-body">
                <div className={`ps-panel${viewMode === "cards" ? " ps-panel--transparent" : ""}`}>
                <div className="ps-panel-stripe" />
                {viewMode === "table" ? (
                  <div className="ps-table-wrap" aria-busy={initialOrdersPending}>
                    <table className="ps-table">
                      <thead>
                        <tr>
                          <th>Cliente</th>
                          <th>Tipo</th>
                          <th>Estado</th>
                          <th>Fecha</th>
                          <th>Archivos</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {initialOrdersPending ? (
                          <DesignerOrderTableSkeleton rows={PER_PAGE} columns={6} />
                        ) : initialOrdersFailed ? (
                          <tr><td colSpan={6} className="ps-table-empty"><OrdersLoadError onRetry={fetchOrders} /></td></tr>
                        ) : filteredOrders.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="ps-table-empty">No hay órdenes que coincidan con los filtros.</td>
                          </tr>
                        ) : (
                          paginatedOrders.map(order => {
                            const fileCount = (orderFiles?.[order.id] || getDesignerFilesFromOrder(order)).length;
                            return (
                            <tr
                              key={order.id}
                              className="row-hover ps-order-row"
                              tabIndex={0}
                              onClick={(event) => handleDesignerOrderRowClick(event, order)}
                              onKeyDown={(event) => handleDesignerOrderRowKeyDown(event, order)}
                              aria-label={`Ver detalles de la orden ${order.id?.slice(0, 8) || ""} de ${order.client_name || "cliente sin nombre"}`}
                            >
                              <td className="td-pad td-name">
                                <div className="ps-client-cell">
                                  <span className="acm-avatar acm-avatar-small">{getInitials(order.client_name)}</span>
                                  <span className="ps-client-cell-main">
                                    <strong title={order.client_name || "Sin cliente"}>{order.client_name || "Sin cliente"}</strong>
                                    <span className="ps-client-cell-badges">
                                      {isReturnedOrder(order) && <ReturnedBadge compact />}
                                      {isNewOrder(order) && <NewOrderBadge compact />}
                                      <OrderReviewBadge review={pendingOrderReviews[order.id]} />
                                      {isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE) && order.production_authorized_at && <span className="acm-badge success" title="Autorizada por Caja o Administración">Lista para enviar</span>}
                                      {getEditLabel(order) && <span className="acm-badge warning">{getEditLabel(order)}</span>}
                                    </span>
                                  </span>
                                </div>
                              </td>
                              <td className="td-pad">
                                {order.order_type === "orden 911" ? <span className="acm-badge danger">911</span> : <span className="acm-badge neutral">Normal</span>}
                              </td>
                              <td className="td-pad"><StatusBadge status={order.status} className="acm-badge" bordered order={order} /></td>
                              <td className="td-pad"><span className="ps-date-badge">{new Date(order.created_at).toLocaleDateString("es-DO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span></td>
                              <td className="td-pad">
                                {fileCount > 0
                                  ? <span className="acm-badge info">{fileCount} {fileCount === 1 ? "Archivo" : "Archivos"}</span>
                                  : <span className="acm-badge neutral">Sin archivos</span>}
                              </td>
                              <td className="td-pad td-actions" data-row-action>
                                <div className="table-actions" data-row-action>
                                  <button className="table-action-btn view" title="Ver detalle" data-designer-order-open={order.id} onClick={(event) => { event.stopPropagation(); handleViewOrder(order); }}>
                                    <Icons.Eye />
                                  </button>
                                  <details className="ps-order-action-menu" data-row-action onClick={(event) => event.stopPropagation()}>
                                    <summary aria-label={`Más acciones para la orden ${order.id?.slice(0, 8) || ""}`} title="Más acciones">Más</summary>
                                    <div className="ps-order-action-menu__items">
                                      {canEditDesignerFullOrder(order, user?.id) && (
                                        <button className="table-action-btn edit" title="Editar orden" aria-label="Editar orden" onClick={(event) => { event.stopPropagation(); setEditingOrder(order); }}>
                                          <Icons.Edit /> <span>Editar orden</span>
                                        </button>
                                      )}
                                      {canDesignerSendInternalOrderToQuote(order, user?.id) && (
                                        <button className="table-action-btn quote" title="Enviar a Caja" aria-label="Enviar a Caja" onClick={(event) => { event.stopPropagation(); setSendingToQuotation(order); }}>
                                          <Icons.Send /> <span>Enviar a Caja</span>
                                        </button>
                                      )}
                                      {canDesignerRouteInternalOrderToProduction(order, user?.id) && (
                                        <button className="table-action-btn production" title="Enviar a producción" aria-label="Enviar a producción" onClick={(event) => { event.stopPropagation(); handleOpenProductionAssignment(order); }}>
                                          <Icons.Package /> <span>Enviar a producción</span>
                                        </button>
                                      )}
                                      {canDesignerReturnInternalOrderToSales(order, user?.id) && (
                                        <button className="table-action-btn cancel" title="Devolver a Ventas" aria-label="Devolver a Ventas" onClick={(event) => { event.stopPropagation(); setReturningToSales(order); }}>
                                          <Icons.ArrowLeft /> <span>Devolver a Ventas</span>
                                        </button>
                                      )}
                                      {_canArchiveDesignerOrder(order) ? (
                                        <button className="table-action-btn archive" title="Archivar" onClick={(event) => { event.stopPropagation(); handleOpenArchiveOrder(order); }}>
                                          <Icons.Archived /> <span>Archivar</span>
                                        </button>
                                      ) : order.is_archived_designer ? (
                                        <button className="table-action-btn archive" disabled title="Orden archivada">
                                          <Icons.Check /> <span>Orden archivada</span>
                                        </button>
                                      ) : null}
                                    </div>
                                  </details>
                                </div>
                              </td>
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  initialOrdersPending ? <DesignerOrderCardsSkeleton /> : initialOrdersFailed ? <OrdersLoadError onRetry={fetchOrders} /> : <div className="ps-cards-grid" ref={cardGridRef}>
                    {cardPage.showCreateTile && (
                      <button type="button" className="ps-order-create-tile" onClick={() => setShowCreate(true)}>
                        <span className="ps-order-create-tile__icon"><Icons.Plus /></span>
                        <strong>Crear orden</strong>
                        <span>Agregar una orden de trabajo</span>
                      </button>
                    )}
                    {filteredOrders.length === 0 && (
                      <p className="ps-table-empty ps-order-cards-empty">No hay órdenes que coincidan con los filtros.</p>
                    )}
                    {paginatedOrders.map(order => {
                      const fileCount = (orderFiles?.[order.id] || getDesignerFilesFromOrder(order)).length;
                      const isUrgent = String(order.order_type || "").toLowerCase().includes("911");
                      return (
                      // Card for each order
                      <div
                        key={order.id}
                        className="ps-order-card"
                        onClick={() => handleViewOrder(order)}
                        data-order-type={isUrgent ? "911" : "normal"}
                      >
                        {/* Card header */}
                        <div className="ps-order-card-header">
                          <div className="ps-order-card-title-row">
                            <div className="ps-order-card-header-item ps-order-card-client-item">
                              <Icons.User className="ps-order-card-icon" aria-hidden="true" />
                              <strong className="ps-order-card-client-name" title={order.client_name || "Sin cliente"}>
                                {order.client_name || "Sin cliente"}
                              </strong>
                            </div>
                            <div className="ps-order-card-header-item ps-order-card-status-item">
                              <Icons.Clock className="ps-order-card-icon" aria-hidden="true" />
                              <StatusBadge status={order.status} className="acm-badge" bordered order={order} />
                            </div>
                          </div>
                          <div className="ps-order-card-id-row">
                            <div className="ps-order-card-id-main">
                              <Icons.Hash className="ps-order-card-icon" aria-hidden="true" />
                              <strong className="ps-order-card-id">Orden #{order.id?.slice(0, 8).toUpperCase()}</strong>
                            </div>
                            <span className="ps-order-card-header-badges">
                              {isReturnedOrder(order) && <ReturnedBadge compact />}
                              {isNewOrder(order) && <NewOrderBadge compact />}
                              <OrderReviewBadge review={pendingOrderReviews[order.id]} />
                              {isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE) && order.production_authorized_at && <span className="acm-badge success" title="Autorizada por Caja o Administración">Lista para enviar</span>}
                              {getEditLabel(order) && <span className="acm-badge warning">{getEditLabel(order)}</span>}
                            </span>
                          </div>
                        </div>

                        <div className="ps-order-card-fields">
                          <div className="ps-order-card-field">
                            <Icons.Users className="ps-order-card-icon" aria-hidden="true" />
                            <div className="ps-order-card-field-content">
                              <span className="ps-order-card-field-label">Vendedor</span>
                              <strong className="ps-order-card-value" title={sellerNames[order.seller_id] || sellerNames[order.created_by] || "Sin asignar"}>
                                {sellerNames[order.seller_id] || sellerNames[order.created_by] || "Sin asignar"}
                              </strong>
                            </div>
                          </div>
                          <div className="ps-order-card-field">
                            <Icons.Package className="ps-order-card-icon" aria-hidden="true" />
                            <div className="ps-order-card-field-content">
                              <span className="ps-order-card-field-label">Tipo</span>
                              {isUrgent
                                ? <span className="acm-badge danger">911</span>
                                : <span className="acm-badge neutral">Normal</span>
                              }
                            </div>
                          </div>
                          <div className="ps-order-card-field">
                            <Icons.Paperclip className="ps-order-card-icon" aria-hidden="true" />
                            <div className="ps-order-card-field-content">
                              <span className="ps-order-card-field-label">Archivos</span>
                              {fileCount > 0
                                ? <span className="acm-badge info">{fileCount} {fileCount === 1 ? "Archivo" : "Archivos"}</span>
                                : <span className="acm-badge neutral">Sin archivos</span>
                              }
                            </div>
                          </div>
                          <div className="ps-order-card-field">
                            <Icons.Calendar className="ps-order-card-icon" aria-hidden="true" />
                            <div className="ps-order-card-field-content">
                              <span className="ps-order-card-field-label">Entrega</span>
                              <span className="ps-order-card-value ps-order-card-delivery">
                                {order.delivery_date
                                  ? new Date(`${String(order.delivery_date).slice(0, 10)}T12:00:00`).toLocaleDateString("es-DO")
                                  : <><Icons.AlertCircle aria-hidden="true" /><span>Sin fecha</span></>}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="ps-order-card-actions">
                          <button className="card-action-btn view-text" data-designer-order-open={order.id} onClick={(event) => { event.stopPropagation(); handleViewOrder(order); }} title="Ver orden" aria-label="Ver orden">
                            Ver orden
                            <Icons.Eye aria-hidden="true" />
                          </button>
                          <div className="ps-order-card-action-buttons">
                            <button className="card-action-btn files-icon" onClick={(event) => { event.stopPropagation(); handleViewOrder(order, { focusDesignFiles: true }); }} title="Abrir archivos de la orden" aria-label="Archivos">
                              <Icons.Paperclip />
                            </button>
                            {canDesignerSendInternalOrderToQuote(order, user?.id) && (
                              <button className="card-action-btn send-icon" onClick={(event) => { event.stopPropagation(); setSendingToQuotation(order); }} title="Enviar a Caja" aria-label="Enviar a Caja">
                                <Icons.Send />
                              </button>
                            )}
                            {_canArchiveDesignerOrder(order) ? (
                              <button className="card-action-btn archive" onClick={(event) => { event.stopPropagation(); handleOpenArchiveOrder(order); }} title="Archivar" aria-label="Archivar orden">
                                <Icons.Archived />
                              </button>
                            ) : order.is_archived_designer ? (
                              <button className="card-action-btn archive" disabled title="Orden archivada" aria-label="Orden archivada">
                                <Icons.Archived />
                              </button>
                            ) : null}
                            {canEditDesignerFullOrder(order, user?.id) && (
                              <button className="card-action-btn edit" onClick={(event) => { event.stopPropagation(); setEditingOrder(order); }} title="Editar orden" aria-label="Editar orden"><Icons.Edit /></button>
                            )}
                            {canDesignerRouteInternalOrderToProduction(order, user?.id) && (
                              <button className="card-action-btn production" onClick={(event) => { event.stopPropagation(); handleOpenProductionAssignment(order); }} title="Enviar a producción" aria-label="Enviar a producción"><Icons.Package /></button>
                            )}
                            {canDesignerReturnInternalOrderToSales(order, user?.id) && (
                              <button className="card-action-btn cancel" onClick={(event) => { event.stopPropagation(); setReturningToSales(order); }} title="Devolver a Ventas" aria-label="Devolver a Ventas"><Icons.ArrowLeft /></button>
                            )}
                            {order.tracking_token && (
                              <span className="ps-order-action-menu__tracking" onClick={(event) => event.stopPropagation()} data-row-action>
                                <OrderTrackingLink orderId={order.id} trackingToken={order.tracking_token} compact />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
                {!initialOrdersPending && !initialOrdersFailed && (viewMode === "cards" ? (
                  <div className="pd-card-pagination"><Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} /></div>
                ) : <Pagination currentPage={safePage} totalPages={tableTotalPages} onPageChange={setPage} />)}
                </div>
              </div>
              </div>
            </section>
            </>
          )}

        </main>
      </div>


      <SharedCreateOrderModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={async () => {
          await fetchOrders();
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
        creationMode="designer"
      />
      <CreateClientModal
        open={showNewClientModal}
        onClose={() => setShowNewClientModal(false)}
        onCreated={handleNewClientCreated}
        supabase={supabase}
        userId={user?.id}
      />
      <MaterialFormModal
        open={showMaterialModal}
        onClose={closeMaterialModal}
        name={materialName}
        areaCode={materialAreaCode}
        areas={materialAreas}
        areasLoading={materialAreasLoading}
        insertedAwaitingRefresh={Boolean(materialInsertedAwaitingRefresh)}
        error={materialError}
        saving={materialSaving}
        onNameChange={(value) => { setMaterialName(value); setMaterialError(""); }}
        onAreaChange={(value) => { setMaterialAreaCode(value); setMaterialError(""); }}
        onSave={handleSaveMaterial}
      />
      <ProductionAssignmentModal
        open={!!productionOrder}
        order={productionOrder}
        loading={productionSaving}
        onClose={() => setProductionOrder(null)}
        onConfirm={handleConfirmProductionAssignment}
      />
      <ReturnToCashierModal
        open={!!returningToCashier}
        handoff={returningToCashier}
        order={selectedOrder}
        onClose={() => setReturningToCashier(null)}
        onConfirm={handleReturnToCashier}
        loading={returningToCashierLoading}
      />
      <ReturnToDesignerModal
        open={!!returningToSales}
        order={returningToSales}
        targetOverride="sales"
        onClose={() => setReturningToSales(null)}
        onConfirm={handleReturnToSales}
        loading={returningToSalesLoading}
      />
      <AssignModal
        open={!!sendingToQuotation}
        onClose={() => { setSendingToQuotation(null); setOriginalQuoterId(null); }}
        onConfirm={handleConfirmSendToQuotation}
        order={sendingToQuotation}
        loading={quotationSending}
        role="quote"
        defaultUserId={originalQuoterId || ""}
        description="Confirma que agregaste los archivos correctos antes de enviar esta orden al proceso de caja."
      />
      <ArchiveOrderModal
        open={!!archivingOrder}
        onClose={() => setArchivingOrder(null)}
        onConfirm={handleConfirmArchiveDesignerOrder}
        order={archivingOrder}
        loading={archiveLoading}
      />
      <DesignerEditOrderModal
        open={Boolean(editingOrder)}
        order={editingOrder}
        clients={clients}
        clientsLoading={clientsLoading}
        productionCatalog={productionCatalog}
        onClose={() => setEditingOrder(null)}
        onSaved={handleSaveDesignerFullOrder}
      />
    </div>
  );
}

