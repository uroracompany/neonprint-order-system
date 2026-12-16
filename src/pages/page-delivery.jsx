import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useOrderDeepLink } from "../hooks/useOrderDeepLink";
import Logo from "../assets/images/logo-neonprint.jpg";
import { supabase } from "../../supabaseClient";
import { getProfileName, listProfileNames } from "../services/profilesService";
import "../css-components/page-delivery.css";
import "../css-components/page-seller.css";
import "../css-components/page-production.css";
import "../components/ui/FilterSelect.css";
import NotificationCenter from "../components/NotificationCenter";
import { useAuth } from "../hooks/useAuth";
import useNotifications from "../hooks/useNotifications";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import { Icons } from "../utils/icons";
import { FilterSelect } from "../components/ui/FilterSelect";
import {
  ARCHIVE_MODULES,
  DELIVERY_STATUS_OPTIONS,
  getOrderStatusConfig,
  ORDER_STATUS,
  PRODUCTION_AREA_LABELS,
  isOrderStatus,
  isPaymentCredit,
  isPaymentDeliveryEligible,
  isPaymentPartial,
  resolveSellerId,
} from "../utils/constants";
import { PaymentBadge, StatusBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { ClientFilterSelect } from "../components/ui/ClientCombobox";
import { loadClients, orderMatchesClientFilter } from "../utils/clients";
import { applyOrdersSnapshot } from "../utils/orderRealtime";
import ArchiveOrderModal from "../components/ui/ArchiveOrderModal";
import NewOrderBadge from "../components/orders/NewOrderBadge";
import {
  archiveOrder,
  canArchiveOrder,
  canRestoreOrder,
  restoreOrder,
} from "../utils/archive";
import { isOrderOverdue } from "../utils/orderDeadline";
import OrderVoucherPreview from "../components/orders/OrderVoucherPreview";
import { getFileNameFromUrl, getOrderOriginLabel, toDisplayDate } from "../utils/constants";
import { DELIVERY_ORDER_SELECT } from "../utils/orderListSelect";

const PAYMENT_DELIVERY_BLOCKED_MESSAGE = "No se puede entregar la orden hasta que esté totalmente pagada o aprobada a crédito.";
// F3-07: an order back in finishing (e.g. during a rework) stays visible to its Delivery owner, but cannot be delivered yet.
const TERMINATION_DELIVERY_WAIT_MESSAGE = "Podrás registrar la entrega cuando Producción la marque como completada.";
const PER_PAGE = 15;

const formatOrderDate = (value, fallback = "Por definir") => {
  if (!value) return fallback;
  return toDisplayDate(value).toLocaleDateString("es-DO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatOrderDateTime = (value, fallback = "Por definir") => {
  if (!value) return fallback;
  return new Date(value).toLocaleString("es-DO", {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const getOrderCode = (order) => `#${order?.id?.slice(0, 8).toUpperCase() || "---"}`;

const getSellerName = (order, sellerDirectory = {}) => (
  sellerDirectory[resolveSellerId(order)] || order?.seller_name || "Vendedor"
);

const getDeliveryConfirmation = (order) => {
  const confirmation = order?.delivery_confirmations;
  return Array.isArray(confirmation) ? confirmation[0] || null : confirmation || null;
};

const CARD_ACCENTS = [
  { color: "#0f1e40", bg: "#F1F5F9", glow: "#F1F5F9" },
  { color: "#10B981", bg: "#DCFCE7", glow: "#DCFCE7" },
  { color: "#991b1b", bg: "#fef2f2", glow: "#fef2f2" },
  { color: "#1E40AF", bg: "#dbeafe", glow: "#dbeafe" },
  { color: "#7e22ce", bg: "#faf5ff", glow: "#faf5ff" },
];

function SummaryCard({ icon, label, value, sub, accentIdx = 0 }) {
  const acc = CARD_ACCENTS[accentIdx];
  return (
    <div className="dlv-card">
      <div className="dlv-card-glow" style={{ background: acc.glow }} />
      <div className="dlv-card-icon" style={{ background: acc.bg, color: acc.color }}>{icon}</div>
      <div className="dlv-card-value">{value}</div>
      <div className="dlv-card-label">{label}</div>
      {sub && <div className="dlv-card-sub" style={{ color: acc.color }}>{sub}</div>}
    </div>
  );
}

export function OrderDetailModal({ onClose, order, onUpdateStatus, onBlockedAction, isClosing = false, triggerElementRef, openRegisterOnOpen = false, onRegisterRequestConsumed }) {
  const [updating, setUpdating] = useState(false);
  const [updateSuccess, setUpdateSuccess] = useState(false);
  const [sellerName, setSellerName] = useState("");
  const [designerName, setDesignerName] = useState("");
  const [quoteName, setQuoteName] = useState("");
  const [prodAssignments, setProdAssignments] = useState([]);
  const [executorType, setExecutorType] = useState("assigned_delivery");
  const [otherExecutorName, setOtherExecutorName] = useState("");
  const [deliveryComment, setDeliveryComment] = useState("");
  const [deliveryFormError, setDeliveryFormError] = useState("");
  const [reworkOpen, setReworkOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [reworkFiles, setReworkFiles] = useState([]);
  const [reworkSelections, setReworkSelections] = useState({});
  const [reworkLoading, setReworkLoading] = useState(false);
  const [reworkError, setReworkError] = useState("");
  const [reworkSuccess, setReworkSuccess] = useState("");
  const [actionError, setActionError] = useState("");
  const reworkDialogRef = useRef(null);
  const registerDialogRef = useRef(null);
  const registerTriggerRef = useRef(null);
  const registerCloseRef = useRef(null);
  const reworkCloseRef = useRef(null);
  const reworkTriggerRef = useRef(null);
  const reworkLoadingRef = useRef(false);
  const otherExecutorInputRef = useRef(null);
  const closeButtonRef = useRef(null);
  const drawerRef = useRef(null);
  const orderId = order?.id;
  const deliveryConfirmations = order?.delivery_confirmations;
  const savedConfirmation = Array.isArray(deliveryConfirmations)
    ? deliveryConfirmations[0] || null
    : deliveryConfirmations || null;
  // F3-05: the open detail now follows remote changes, so the registration form must not be re-hydrated just because a
  // fresh copy of the order arrived. It depends on the saved confirmation's content, not on the object identity.
  const savedConfirmationKey = JSON.stringify(savedConfirmation
    ? [savedConfirmation.executor_type || "", savedConfirmation.executor_name || "", savedConfirmation.delivery_comment || ""]
    : null);

  useEffect(() => {
    if (!orderId) return undefined;
    const trigger = triggerElementRef?.current;
    closeButtonRef.current?.focus();
    return () => {
      if (trigger?.isConnected) trigger.focus();
    };
  }, [orderId, triggerElementRef]);

  useEffect(() => {
    if (!orderId || reworkOpen || registerOpen) return undefined;
    const handleDrawerKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      const drawer = drawerRef.current;
      if (!drawer) return;
      const focusable = Array.from(drawer.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => {
        const style = window.getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden";
      });

      if (focusable.length === 0) {
        event.preventDefault();
        drawer.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const focusEscaped = !drawer.contains(document.activeElement);
      if (focusEscaped) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleDrawerKeyDown);
    return () => document.removeEventListener("keydown", handleDrawerKeyDown);
  }, [orderId, onClose, reworkOpen, registerOpen]);

  useEffect(() => {
    reworkLoadingRef.current = reworkLoading;
  }, [reworkLoading]);

  useEffect(() => {
    if (order?.seller_name) {
      setSellerName(order.seller_name);
      return;
    }
    const sellerId = resolveSellerId(order);
    if (!sellerId) {
      setSellerName("");
      return;
    }
    getProfileName(sellerId)
      .then(({ data }) => setSellerName(data?.name || ""));
  }, [order]);

  useEffect(() => {
    if (!order?.designer_id) {
      setDesignerName("");
      return;
    }
    getProfileName(order.designer_id)
      .then(({ data }) => setDesignerName(data?.name || ""));
  }, [order?.designer_id]);

  useEffect(() => {
    const quoteId = order?.quote_id || order?.quotation_id || order?.quote_user_id;
    if (!quoteId) {
      setQuoteName("");
      return;
    }
    getProfileName(quoteId)
      .then(({ data }) => setQuoteName(data?.name || ""));
  }, [order?.quote_id, order?.quotation_id, order?.quote_user_id]);

  useEffect(() => {
    if (!order?.id) return;
    let active = true;

    Promise.all([
      supabase.from("order_production_assignments")
        .select("assigned_to, production_area_code")
        .eq("order_id", order.id),
      supabase.from("order_production_files")
        .select("production_area_code, status, assigned_to")
        .eq("order_id", order.id),
    ]).then(async ([assignRes, filesRes]) => {
      if (!active) return;
      const assignments = assignRes.data || [];
      const files = filesRes.data || [];
      if (assignments.length === 0) {
        setProdAssignments([]);
        return;
      }

      const assignedUserIds = [...new Set(assignments.map((item) => item.assigned_to).filter(Boolean))];
      const fileUserIds = [...new Set(files.map((item) => item.assigned_to).filter(Boolean))];
      const allUserIds = [...new Set([...assignedUserIds, ...fileUserIds])];
      const { data: profiles } = allUserIds.length > 0
        ? await listProfileNames(allUserIds)
        : { data: [] };
      if (!active) return;

      const nameMap = Object.fromEntries((profiles || []).map((profile) => [profile.id, profile.name]));
      const filesByArea = {};
      files.forEach((file) => {
        const area = file.production_area_code;
        if (!filesByArea[area]) filesByArea[area] = { total: 0 };
        filesByArea[area].total += 1;
      });

      setProdAssignments(assignments.map((assignment) => {
        const count = filesByArea[assignment.production_area_code]?.total || 0;
        return {
          area: assignment.production_area_code,
          fileCount: count,
          name: nameMap[assignment.assigned_to] || "Asignado",
        };
      }));
    });

    return () => {
      active = false;
    };
  }, [order?.id]);

  useEffect(() => {
    const [executorTypeSaved, executorNameSaved, deliveryCommentSaved] = JSON.parse(savedConfirmationKey) || [];
    setExecutorType(executorTypeSaved || "assigned_delivery");
    setOtherExecutorName(executorTypeSaved === "other_person" ? executorNameSaved || "" : "");
    setDeliveryComment(deliveryCommentSaved || "");
    setDeliveryFormError("");
    // Opening (or closing) the registration dialog always starts from a clean form, never from a previous attempt.
    if (registerOpen) setActionError("");
  }, [orderId, savedConfirmationKey, registerOpen]);

  useEffect(() => {
    setRegisterOpen(false);
    setReworkOpen(false);
    setReworkFiles([]);
    setReworkSelections({});
    setReworkError("");
    setReworkSuccess("");
    setActionError("");
  }, [order?.id]);

  // The card's "Registrar entrega" opens the drawer with the registration dialog already open. The request is consumed right
  // away by the page; only an explicit request opens it (its reset must never close an already open dialog).
  useEffect(() => {
    if (!openRegisterOnOpen || !orderId) return;
    setRegisterOpen(true);
    onRegisterRequestConsumed?.(orderId);
  }, [openRegisterOnOpen, orderId, onRegisterRequestConsumed]);

  useEffect(() => {
    if (!reworkOpen || !order?.id) return undefined;
    let active = true;
    setReworkLoading(true);
    setReworkError("");
    setReworkSuccess("");
    supabase.from("order_production_files")
      .select("id, filename, url, production_area_code, assigned_to, status")
      .eq("order_id", order.id)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setReworkFiles([]);
          setReworkError("No se pudieron cargar los archivos de la orden.");
          return;
        }
        setReworkFiles(Array.isArray(data) ? data : []);
      })
      .finally(() => { if (active) setReworkLoading(false); });
    return () => { active = false; };
  }, [reworkOpen, order?.id]);

  useEffect(() => {
    if (!reworkOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !reworkLoadingRef.current) {
        event.preventDefault();
        setReworkOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = reworkDialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    reworkCloseRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      reworkTriggerRef.current?.focus();
    };
  }, [reworkOpen]);

  const registerBusyRef = useRef(false);
  registerBusyRef.current = updating;
  useEffect(() => {
    if (!registerOpen) return undefined;
    const trigger = registerTriggerRef.current;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !registerBusyRef.current) {
        event.preventDefault();
        setRegisterOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(registerDialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ) || []);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    (registerDialogRef.current?.querySelector('input[type="radio"]:checked') || registerCloseRef.current)?.focus();
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (trigger?.isConnected) trigger.focus();
    };
  }, [registerOpen]);

  const getReworkErrorMessage = (error) => {
    const message = error?.message || "No se pudo devolver los archivos a producción.";
    return message.includes("ORDER_STALE")
      ? "La orden cambió en otro lugar. Actualiza la lista e inténtalo de nuevo."
      : message;
  };

  const handleUpdateStatus = async (newStatus) => {
    if (order.is_archived_delivery) return;

    if (newStatus === ORDER_STATUS.IN_DELIVERED && !isPaymentDeliveryEligible(order.payment_status)) {
      onBlockedAction?.(order, PAYMENT_DELIVERY_BLOCKED_MESSAGE);
      return;
    }

    const isDelivery = newStatus === ORDER_STATUS.IN_DELIVERED;
    const isReversal = newStatus === ORDER_STATUS.IN_COMPLETED;
    if (!isDelivery && !isReversal) {
      setActionError("Transición de Delivery no permitida.");
      return;
    }

    const normalizedOtherExecutorName = otherExecutorName.trim();
    if (isDelivery && executorType === "other_person" && !normalizedOtherExecutorName) {
      setDeliveryFormError("Indica el nombre de la otra persona que realizó la entrega.");
      otherExecutorInputRef.current?.focus();
      return;
    }

    setDeliveryFormError("");
    setUpdating(true);
    setActionError("");
    try {
      const { data: updatedOrder, error } = isDelivery
        ? await supabase.rpc("delivery_mark_order_delivered", {
          p_order_id: order.id,
          p_executor_type: executorType,
          p_other_executor_name: executorType === "other_person" ? normalizedOtherExecutorName : null,
          p_delivery_comment: deliveryComment.trim() || null,
        })
        : await supabase.rpc("delivery_revert_order_to_completed", {
          p_order_id: order.id,
          p_expected_updated_at: order.updated_at,
        });

      if (error) throw error;
      if (!updatedOrder) throw new Error("La orden ya no esta asignada a tu perfil de Delivery.");

      setUpdateSuccess(true);
      if (isReversal) {
        await onUpdateStatus?.();
        onClose();
        return;
      }
      setTimeout(() => {
        setUpdateSuccess(false);
        onUpdateStatus?.();
        onClose();
      }, 1100);
    } catch (err) {
      console.error("Error updating status:", err);
      setActionError(getReworkErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  };

  const truncateFilename = (name) => {
    if (!name || name.length <= 32) return name;
    const dotIndex = name.lastIndexOf(".");
    if (dotIndex > 0 && dotIndex < name.length - 1) {
      const ext = name.slice(dotIndex);
      const base = name.slice(0, dotIndex);
      const maxBase = 24;
      if (base.length > maxBase) return `${base.slice(0, maxBase)}…${ext}`;
    }
    return `${name.slice(0, 28)}…`;
  };

  const formatAreaLabel = (label) => {
    const lower = String(label).toLowerCase();
    if (lower.startsWith("área") || lower.startsWith("area")) return label;
    return `Área ${label}`;
  };

  const toggleReworkFile = (fileId) => {
    setReworkSelections((current) => {
      const next = { ...current };
      if (Object.prototype.hasOwnProperty.call(next, fileId)) delete next[fileId];
      else next[fileId] = "";
      return next;
    });
  };

  const updateReworkNote = (fileId, note) => {
    setReworkSelections((current) => ({ ...current, [fileId]: note }));
  };

  const selectedReworkItems = reworkFiles
    .filter((file) => Object.prototype.hasOwnProperty.call(reworkSelections, file.id))
    .map((file) => ({ file, correction_note: String(reworkSelections[file.id] || "").trim() }));
  const hasInvalidReworkNote = selectedReworkItems.some(({ correction_note }) => correction_note.length < 1 || correction_note.length > 1000);

  const handleReturnFilesToProduction = async () => {
    if (selectedReworkItems.length === 0 || hasInvalidReworkNote || reworkLoading) return;
    setReworkLoading(true);
    setReworkError("");
    try {
      const { error } = await supabase.rpc("delivery_return_completed_files_to_production", {
        p_order_id: order.id,
        p_items: selectedReworkItems.map(({ file, correction_note }) => ({ file_id: file.id, correction_note })),
        p_expected_updated_at: order.updated_at,
      });
      if (error) throw error;
      setReworkOpen(false);
      setReworkSelections({});
      setReworkSuccess("La devolución fue enviada correctamente a Producción.");
      await onUpdateStatus?.();
      // The order went back to Production and left Entrega: close the detail so a stale
      // "Completada" with "Registrar entrega" never stays on screen (F3-01).
      onClose?.();
    } catch (error) {
      console.error("Error returning delivery files to production:", error);
      setReworkError(getReworkErrorMessage(error));
    } finally {
      setReworkLoading(false);
    }
  };

  if (!order) return null;

  const isCompleted = isOrderStatus(order.status, ORDER_STATUS.IN_COMPLETED);
  const isDelivered = isOrderStatus(order.status, ORDER_STATUS.IN_DELIVERED);
  const hasPartialPayment = isPaymentPartial(order.payment_status);
  const hasCreditPayment = isPaymentCredit(order.payment_status);
  const deliveryBlockedByPayment = !isPaymentDeliveryEligible(order.payment_status);
  const deliveryConfirmation = getDeliveryConfirmation(order);
  const legacyDeliveryNote = !deliveryConfirmation ? String(order.delivery_note || "").trim() : "";

  return (
    <>
    <div className={`pd-modal-overlay dlv-order-drawer-overlay${isClosing ? " is-closing" : ""}`} onClick={(event) => event.target === event.currentTarget && onClose()} aria-hidden={reworkOpen || isClosing || undefined} inert={reworkOpen || isClosing}>
      <section ref={drawerRef} tabIndex={-1} className={`pd-modal dlv-order-drawer${isClosing ? " is-closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="pd-detail-title">
        <div className="pd-sheet-handle" />
        <header className="pd-modal-header">
          <div className="pd-modal-title">
            <span>{getOrderCode(order)}</span>
            <h3 id="pd-detail-title">Detalle de entrega</h3>
          </div>
          <button ref={closeButtonRef} className="pd-icon-btn" type="button" onClick={onClose} aria-label="Cerrar detalle" disabled={isClosing}>
            <Icons.Close />
          </button>
        </header>

        <div className="pd-modal-body">
          {updateSuccess && (
            <div className="pd-alert success">
              <Icons.Check />
              Orden actualizada correctamente
            </div>
          )}

          {actionError && (
            <div className="pd-alert warning" role="alert"><Icons.AlertCircle />{actionError}</div>
          )}

          {reworkSuccess && (
            <div className="pd-alert success" role="status"><Icons.Check />{reworkSuccess}</div>
          )}

          {order.is_archived_delivery && (
            <div className="pd-alert warning">
              <Icons.AlertCircle />
              Esta orden está archivada. No se pueden cambiar sus estados.
            </div>
          )}

          {hasPartialPayment && (
            <div className="pd-alert warning">
              <Icons.AlertCircle />
              {PAYMENT_DELIVERY_BLOCKED_MESSAGE}
            </div>
          )}

          {hasCreditPayment && (
            <div className="pd-alert credit">
              <Icons.AlertCircle />
              Esta orden puede entregarse, pero queda como crédito pendiente de cobro.
            </div>
          )}

          <section className="pd-detail-section pd-delivery-essential-summary" aria-label="Resumen de la orden">
            <div className="pd-detail-status-row">
              <StatusBadge status={order.status} className="pd-badge" showDot={false} order={order} />
              <PaymentBadge status={order.payment_status} className="pd-badge" />
              {order.order_type === "orden 911" ? (
                <span className="pd-badge-911">911</span>
              ) : (
                <span className="pd-badge-normal">Normal</span>
              )}
            </div>
            <h4 className="pd-detail-client pd-delivery-summary-client" title={order.client_name || undefined}>{order.client_name || "Cliente sin nombre"}</h4>
            <dl className="pd-delivery-summary-facts">
              <div>
                <dt><Icons.Calendar />Fecha de entrega</dt>
                <dd>{formatOrderDate(order.delivery_date)}</dd>
              </div>
              <div>
                <dt><Icons.User />Contacto</dt>
                <dd>{order.client_contact || "Sin contacto"}</dd>
              </div>
            </dl>
          </section>

          {order.preview_image && <OrderVoucherPreview order={order} className="pd-delivery-voucher" />}

          <div className="pd-delivery-detail-support-grid">
            <section className="pd-detail-section">
              <div className="pd-detail-section-title">
                <Icons.Orders />
                <h4>Datos de la orden</h4>
              </div>
              <dl className="pd-detail-grid">
                {/* Day 6: whoever hands the order over must know what it is. */}
                <div className="full">
                  <dt>Descripción del trabajo</dt>
                  <dd>{order.description?.trim() || "Sin descripción del trabajo"}</dd>
                </div>
                <div>
                  <dt>Creada</dt>
                  <dd>{formatOrderDateTime(order.created_at, "Sin fecha")}</dd>
                </div>
                <div>
                  <dt>Material</dt>
                  <dd>{order.material || "No especificado"}</dd>
                </div>
                {order.quantity && (
                  <div>
                    <dt>Cantidad</dt>
                    <dd>{order.quantity} unidades</dd>
                  </div>
                )}
              </dl>
            </section>

            <section className="pd-detail-section">
              <div className="pd-detail-section-title">
                <Icons.Users />
                <h4>Equipo</h4>
              </div>
              <dl className="pd-detail-grid compact">
                <div>
                  <dt>{getOrderOriginLabel(order)}</dt>
                  <dd>{sellerName || "No especificado"}</dd>
                </div>
                <div>
                  <dt>Diseñador</dt>
                  <dd>{order?.designer_id ? (designerName || "Asignado") : "No aplica"}</dd>
                </div>
                <div>
                  <dt>Caja</dt>
                  <dd>{quoteName || "No asignado"}</dd>
                </div>
                {prodAssignments.map((assignment) => (
                  <div key={assignment.area}>
                    <dt>{PRODUCTION_AREA_LABELS[assignment.area] || assignment.area}</dt>
                    <dd>{assignment.name} · {assignment.fileCount} archivo{assignment.fileCount === 1 ? "" : "s"}</dd>
                  </div>
                ))}
              </dl>
            </section>

          {(deliveryConfirmation || legacyDeliveryNote) && (
            <section className="pd-detail-section pd-delivery-confirmation-summary pd-delivery-wide-section" aria-label="Registro de entrega">
              <div className="pd-detail-section-title">
                <Icons.CheckCircle />
                <h4>Registro de entrega</h4>
              </div>
              {deliveryConfirmation ? (
                <dl className="pd-detail-grid compact">
                  <div>
                    <dt>Entregó</dt>
                    <dd>{deliveryConfirmation.executor_name}</dd>
                  </div>
                  <div>
                    <dt>Confirmada</dt>
                    <dd>{formatOrderDateTime(deliveryConfirmation.confirmed_at)}</dd>
                  </div>
                  {deliveryConfirmation.delivery_comment && (
                    <div className="full">
                      <dt>Comentario de entrega</dt>
                      <dd>{deliveryConfirmation.delivery_comment}</dd>
                    </div>
                  )}
                </dl>
              ) : (
                <div className="pd-delivery-legacy-note">
                  <strong>Comentario de entrega (registro histórico)</strong>
                  <p>{legacyDeliveryNote}</p>
                </div>
              )}
            </section>
          )}

          </div>
        </div>

        <footer className="pd-modal-footer">
          {isCompleted && (
            <div className="pd-modal-footer-actions">
              <button
                className="pd-btn pd-btn-primary"
                type="button"
                onClick={(event) => { registerTriggerRef.current = event.currentTarget; setRegisterOpen(true); }}
                disabled={updating || order.is_archived_delivery || deliveryBlockedByPayment}
                title={deliveryBlockedByPayment ? PAYMENT_DELIVERY_BLOCKED_MESSAGE : "Registrar entrega"}
                aria-haspopup="dialog"
              >
                <Icons.Check />
                {deliveryBlockedByPayment ? "Entrega bloqueada" : "Registrar entrega"}
              </button>
              <button className="pd-btn pd-btn-secondary" type="button" onClick={(event) => { reworkTriggerRef.current = event.currentTarget; setReworkOpen(true); }} disabled={updating || order.is_archived_delivery}>
                <Icons.Refresh /> Devolver archivos a producción
              </button>
              <button className="pd-btn pd-btn-secondary" type="button" onClick={onClose}>
                Cerrar
              </button>
            </div>
          )}

          {isDelivered && (
            <div className="pd-modal-footer-actions">
              <button
                className="pd-btn pd-btn-primary"
                type="button"
                onClick={() => handleUpdateStatus(ORDER_STATUS.IN_COMPLETED)}
                disabled={updating || order.is_archived_delivery}
                title={order.is_archived_delivery ? "No se pueden cambiar estados de órdenes archivadas" : "Devolver a completada"}
              >
                {updating ? <span className="pd-btn-spinner" /> : <Icons.Refresh />}
                Devolver a completada
              </button>
              <button className="pd-btn pd-btn-secondary" type="button" onClick={onClose}>
                Cerrar
              </button>
            </div>
          )}

          {!isCompleted && !isDelivered && (
            <div className="pd-modal-footer-actions">
              <button className="pd-btn pd-btn-secondary" type="button" onClick={onClose}>
                Cerrar
              </button>
            </div>
          )}
        </footer>
      </section>
      </div>
      {registerOpen && isCompleted && (
      <div className="pd-modal-overlay pd-rework-overlay pd-register-overlay">
        <section className="pd-rework-modal pd-register-modal" ref={registerDialogRef} role="dialog" aria-modal="true" aria-labelledby="delivery-confirmation-title" aria-describedby="pd-register-description">
          <header className="pd-modal-header">
            <div className="pd-modal-title"><span>{getOrderCode(order)}</span><h3 id="delivery-confirmation-title">Registrar entrega</h3></div>
            <button className="pd-icon-btn" ref={registerCloseRef} type="button" onClick={() => setRegisterOpen(false)} disabled={updating} aria-label="Cerrar registro de entrega"><Icons.Close /></button>
          </header>
          <div className="pd-register-body pd-delivery-confirmation-form">
            <p id="pd-register-description" className="pd-register-intro">Confirma quién entregó la orden. Al registrarla pasará a <strong>Entregada</strong>.</p>
            <dl className="pd-register-summary">
              <div><dt>Cliente</dt><dd title={order.client_name || undefined}>{order.client_name || "Cliente sin nombre"}</dd></div>
              <div><dt>Fecha de entrega</dt><dd>{formatOrderDate(order.delivery_date, "Por definir")}</dd></div>
            </dl>
            {updateSuccess && (
              <div className="pd-alert success" role="status"><Icons.Check />Entrega registrada correctamente</div>
            )}
            {actionError && (
              <div className="pd-alert warning" role="alert"><Icons.AlertCircle />{actionError}</div>
            )}
            <fieldset disabled={updating || order.is_archived_delivery || deliveryBlockedByPayment}>
              <legend>¿Quién realizó la entrega?</legend>
              <div className="pd-delivery-executor-options" role="radiogroup" aria-label="Quién realizó la entrega">
                <label>
                  <input
                    type="radio"
                    name="delivery-executor"
                    value="assigned_delivery"
                    checked={executorType === "assigned_delivery"}
                    onChange={() => { setExecutorType("assigned_delivery"); setDeliveryFormError(""); }}
                  />
                  Yo, responsable asignado
                </label>
                <label>
                  <input
                    type="radio"
                    name="delivery-executor"
                    value="other_person"
                    checked={executorType === "other_person"}
                    onChange={() => setExecutorType("other_person")}
                  />
                  Otra persona
                </label>
              </div>
              {executorType === "other_person" && (
                <div className="pd-delivery-field">
                  <label htmlFor="delivery-other-executor">Nombre de la persona que entregó</label>
                  <input
                    id="delivery-other-executor"
                    ref={otherExecutorInputRef}
                    type="text"
                    value={otherExecutorName}
                    onChange={(event) => { setOtherExecutorName(event.target.value); setDeliveryFormError(""); }}
                    maxLength={200}
                    required
                    aria-invalid={Boolean(deliveryFormError) || undefined}
                    aria-describedby={deliveryFormError ? "delivery-other-executor-error" : undefined}
                  />
                  {deliveryFormError && <p id="delivery-other-executor-error" className="pd-delivery-form-error" role="alert">{deliveryFormError}</p>}
                </div>
              )}
              <div className="pd-delivery-field">
                <label htmlFor="delivery-comment">Comentario de entrega <span>(opcional)</span></label>
                <textarea
                  id="delivery-comment"
                  className="pd-delivery-textarea"
                  placeholder="Escribe un comentario sobre la entrega..."
                  value={deliveryComment}
                  onChange={(event) => setDeliveryComment(event.target.value)}
                  rows={4}
                  maxLength={500}
                />
                <span className="pd-delivery-character-count">{deliveryComment.length}/500</span>
              </div>
            </fieldset>
          </div>
          <footer className="pd-modal-footer"><div className="pd-modal-footer-actions">
            <button className="pd-btn pd-btn-secondary" type="button" onClick={() => setRegisterOpen(false)} disabled={updating}>Cancelar</button>
            <button
              className="pd-btn pd-btn-primary"
              type="button"
              onClick={() => handleUpdateStatus(ORDER_STATUS.IN_DELIVERED)}
              disabled={updating || order.is_archived_delivery || deliveryBlockedByPayment}
              title={deliveryBlockedByPayment ? PAYMENT_DELIVERY_BLOCKED_MESSAGE : "Confirmar entrega"}
            >
              {updating ? <span className="pd-btn-spinner" /> : <Icons.Check />}
              Confirmar entrega
            </button>
          </div></footer>
        </section>
      </div>
      )}
      {reworkOpen && (
      <div className="pd-modal-overlay pd-rework-overlay">
        <section className="pd-rework-modal" ref={reworkDialogRef} role="dialog" aria-modal="true" aria-labelledby="pd-rework-title" aria-describedby="pd-rework-description">
          <header className="pd-modal-header">
            <div className="pd-modal-title"><span>{getOrderCode(order)}</span><h3 id="pd-rework-title">Devolver archivos a producción</h3></div>
            <button className="pd-icon-btn" ref={reworkCloseRef} type="button" onClick={() => setReworkOpen(false)} disabled={reworkLoading} aria-label="Cerrar devolución de archivos"><Icons.Close /></button>
          </header>
          <div className="pd-rework-body">
            <p id="pd-rework-description" className="pd-rework-intro">Selecciona solo los archivos con inconvenientes e indica qué debe corregirse en cada uno.</p>
            {reworkError && <div className="pd-alert warning" role="alert"><Icons.AlertCircle />{reworkError}</div>}
            {reworkLoading && reworkFiles.length === 0 ? <p role="status">Cargando archivos…</p> : (
              <div className="pd-rework-list">
                {reworkFiles.map((file) => {
                  const selected = Object.prototype.hasOwnProperty.call(reworkSelections, file.id);
                  const completed = file.status === "completed";
                  const note = reworkSelections[file.id] || "";
                  const noteInvalid = selected && (note.trim().length < 1 || note.trim().length > 1000);
                  const rawName = file.filename || getFileNameFromUrl(file.url) || "Archivo sin nombre";
                  const displayName = truncateFilename(rawName);
                  // F3-03: the reference name the designer gave each file tells two same-named files apart.
                  const referenceName = file.public_label?.trim() || "";
                  const areaLabel = formatAreaLabel(PRODUCTION_AREA_LABELS[file.production_area_code] || file.production_area_code || "Área sin asignar");
                  return (
                    <article className="pd-rework-file" key={file.id}>
                      <label className="pd-rework-file-toggle">
                        <input type="checkbox" aria-label={`Devolver ${referenceName || rawName} (${areaLabel})`} checked={selected} onChange={() => toggleReworkFile(file.id)} disabled={!completed || reworkLoading} />
                        <span><strong className="pd-rework-filename" title={rawName}>{referenceName || displayName}</strong><small className="pd-rework-area">{referenceName ? `${areaLabel} · ${displayName}` : areaLabel}</small></span>
                      </label>
                      {!completed && <p className="pd-rework-correct">Este archivo no está completado y no puede devolverse.</p>}
                      {completed && !selected && <p className="pd-rework-correct pd-rework-correct--warning">Correcto: permanecerá completado si no lo seleccionas.</p>}
                      {selected && <div className="pd-rework-note">
                        <label htmlFor={`rework-note-${file.id}`}>Motivo de devolución para <span className="pd-rework-filename-green">{referenceName || file.filename || "este archivo"}</span></label>
                        <textarea id={`rework-note-${file.id}`} value={note} onChange={(event) => updateReworkNote(file.id, event.target.value)} maxLength={1000} rows={3} disabled={reworkLoading} aria-invalid={noteInvalid || undefined} aria-describedby={noteInvalid ? `rework-note-error-${file.id}` : undefined} />
                        <span>{note.trim().length}/1000</span>
                        {noteInvalid && <p id={`rework-note-error-${file.id}`} className="pd-rework-note-error">Escribe una explicación de 1 a 1000 caracteres.</p>}
                      </div>}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
          <footer className="pd-modal-footer"><div className="pd-modal-footer-actions">
            <button className="pd-btn pd-btn-secondary" type="button" onClick={() => setReworkOpen(false)} disabled={reworkLoading}>Cancelar</button>
            <button className="pd-btn pd-btn-primary pd-btn-rework" type="button" onClick={handleReturnFilesToProduction} disabled={reworkLoading || selectedReworkItems.length === 0 || hasInvalidReworkNote}>
              {reworkLoading ? <span className="pd-btn-spinner" /> : <Icons.ArrowLeft />}Devolver {selectedReworkItems.length || ""} archivo{selectedReworkItems.length === 1 ? "" : "s"}
            </button>
          </div></footer>
        </section>
      </div>
      )}
    </>
  );
}

export default function PageDelivery() {
  const navigate = useNavigate();
  const { user: authUser, signOut } = useAuth();
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterClient, setFilterClient] = useState("all");
  const [filterArchive, setFilterArchive] = useState("active");
  const [filterOverdue, setFilterOverdue] = useState("all");
  const [clients, setClients] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isOrderDrawerClosing, setIsOrderDrawerClosing] = useState(false);
  const [archivingOrder, setArchivingOrder] = useState(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [sellerDirectory, setSellerDirectory] = useState({});
  const [returnedFromProduction, setReturnedFromProduction] = useState({});
  const [registerRequestOrderId, setRegisterRequestOrderId] = useState(null);
  const clientsLoadedRef = useRef(false);
  const drawerCloseTimerRef = useRef(null);
  const drawerTriggerElementRef = useRef(null);
  const notif = useNotifications(user?.id);
  const newOrderAssignments = useNewOrderAssignments(user?.id, "delivery");
  const pendingNewAssignments = newOrderAssignments.pendingByOrder;

  useEffect(() => () => {
    if (drawerCloseTimerRef.current) window.clearTimeout(drawerCloseTimerRef.current);
  }, []);

  const refreshOrders = useCallback(async (silent = false) => {
    if (!user?.id) return;
    if (!silent) setLoading(true);
    const { data, error } = await supabase
      .from("orders")
      .select(DELIVERY_ORDER_SELECT)
      .in("status", DELIVERY_STATUS_OPTIONS)
      .eq("delivery_id", user.id)
      .order("created_at", { ascending: false });

    if (!error && data) {
      // F3-05: an open detail follows remote changes (for example Caja completing a partial payment); an order that
      // briefly drops out of a background snapshot keeps its detail open.
      applyOrdersSnapshot({
        orders: data,
        setOrders,
        setSelectedOrder,
        preserveOpenOrderState: false,
        preserveMissingOpenOrders: true,
      });
      const orderIds = data.map((order) => order.id).filter(Boolean);
      if (orderIds.length === 0) {
        setReturnedFromProduction({});
      } else {
        const { data: returnedBadges, error: returnedBadgesError } = await supabase
          .rpc("get_pending_delivery_rework_return_badges", { p_order_ids: orderIds });
        if (returnedBadgesError) {
          console.error("Error loading returned production badges:", returnedBadgesError);
        } else {
          setReturnedFromProduction(Object.fromEntries(
            (returnedBadges || []).map((handoff) => [handoff.order_id, handoff]),
          ));
        }
      }
    }
    if (!silent) setLoading(false);
  }, [user]);

  useEffect(() => {
    setUser(authUser || null);
  }, [authUser]);

  useEffect(() => {
    if (clientsLoadedRef.current) return;
    clientsLoadedRef.current = true;
    loadClients(supabase).then(setClients);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    refreshOrders();
  }, [user?.id, refreshOrders]);

  useEffect(() => {
    const sellerIds = [...new Set(orders.map((order) => resolveSellerId(order)).filter(Boolean))];
    if (sellerIds.length === 0) return;

    const missingIds = sellerIds.filter((id) => !sellerDirectory[id]);
    if (missingIds.length === 0) return;

    listProfileNames(missingIds)
      .then(({ data }) => {
        if (!data) return;
        setSellerDirectory((prev) => ({
          ...prev,
          ...Object.fromEntries(data.map((profile) => [profile.id, profile.name || "Vendedor"])),
        }));
      });
  }, [orders, sellerDirectory]);

  const refreshDeliveryOrdersSilently = useCallback(() => refreshOrders(true), [refreshOrders]);
  useOrdersRealtimeSync({
    userId: user?.id,
    scope: "delivery",
    refreshOrders: refreshDeliveryOrdersSilently,
  });

  const handleLogout = async () => {
    await signOut();
    navigate("/");
  };

  const filteredOrders = orders.filter((order) => {
    const q = search.toLowerCase();
    const sellerName = getSellerName(order, sellerDirectory).toLowerCase();
    const matchesSearch = !q
      || order.client_name?.toLowerCase().includes(q)
      || order.description?.toLowerCase().includes(q)
      || order.id?.toLowerCase().includes(q)
      || sellerName.includes(q);
    const matchesStatus = filterStatus === "all" || isOrderStatus(order.status, filterStatus);
    const matchesClient = orderMatchesClientFilter(order, filterClient);
    const matchesOverdue = filterOverdue === "all" || isOrderOverdue(order);
    const matchesArchive =
      (filterArchive === "active" && !order.is_archived_delivery)
      || (filterArchive === "archived" && order.is_archived_delivery);

    return matchesSearch && matchesStatus && matchesClient && matchesArchive && matchesOverdue;
  });

  const totalPages = Math.ceil(filteredOrders.length / PER_PAGE) || 1;
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = filteredOrders.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);
  const activeOrders = orders.filter((order) => !order.is_archived_delivery);

  useEffect(() => {
    setPage(1);
  }, [search, filterStatus, filterClient, filterArchive, filterOverdue]);

  const metrics = [
    {
      icon: <Icons.Package />,
      label: "Listas",
      sub: "Órdenes listas",
      accentIdx: 0,
      value: activeOrders.filter((order) => isOrderStatus(order.status, ORDER_STATUS.IN_COMPLETED)).length,
    },
    {
      icon: <Icons.CheckCircle />,
      label: "Entregadas",
      sub: "Entregadas al cliente",
      accentIdx: 1,
      value: activeOrders.filter((order) => isOrderStatus(order.status, ORDER_STATUS.IN_DELIVERED)).length,
    },
    {
      icon: <Icons.AlertCircle />,
      label: "Bloqueadas",
      sub: "Pendientes de revisión",
      accentIdx: 2,
      value: activeOrders.filter((order) => (
        isOrderStatus(order.status, ORDER_STATUS.IN_COMPLETED)
        && !isPaymentDeliveryEligible(order.payment_status)
      )).length,
    },
    {
      icon: <Icons.Clock />,
      label: "Pago parcial",
      sub: "Pendientes de saldo",
      accentIdx: 3,
      value: activeOrders.filter((order) => isPaymentPartial(order.payment_status)).length,
    },
    {
      icon: <Icons.Money />,
      label: "Pago a crédito",
      sub: "Pendientes de cobro",
      accentIdx: 4,
      value: activeOrders.filter((order) => isPaymentCredit(order.payment_status)).length,
    },
  ];

  const notifyPartialPaymentBlocked = (order, message = PAYMENT_DELIVERY_BLOCKED_MESSAGE) => {
    notif.showActionNotification({
      type: "order_cancelled",
      label: "Entrega bloqueada",
      orderTitle: order?.client_name || order?.description || getOrderCode(order),
      orderId: order?.id || null,
      message,
      metadata: { event_kind: "partial_payment_delivery_blocked" },
    });
  };

  const prepareOrderDrawerOpen = (triggerElement) => {
    if (drawerCloseTimerRef.current) {
      window.clearTimeout(drawerCloseTimerRef.current);
      drawerCloseTimerRef.current = null;
    }
    setIsOrderDrawerClosing(false);
    drawerTriggerElementRef.current = triggerElement || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  };

  const handleOpenDeliveryForm = (event, orderId) => {
    event.stopPropagation();
    const order = orders.find((item) => item.id === orderId);
    if (!isPaymentDeliveryEligible(order?.payment_status)) {
      notifyPartialPaymentBlocked(order);
      return;
    }
    prepareOrderDrawerOpen(event.currentTarget);
    setSelectedOrder(order || null);
    // Open the registration dialog right away (it still needs the user's explicit confirmation to mark the order delivered).
    setRegisterRequestOrderId(order?.id || null);
  };
  const consumeRegisterRequest = useCallback((orderId) => {
    setRegisterRequestOrderId((current) => (current === orderId ? null : current));
  }, []);

  const handleArchiveOrder = (order) => {
    if (!canArchiveOrder(order, ARCHIVE_MODULES.DELIVERY, user?.id)) return;
    setArchivingOrder(order);
  };

  const handleConfirmArchiveOrder = async () => {
    if (!archivingOrder) return;
    setArchiveLoading(true);
    const { error } = await archiveOrder(archivingOrder, ARCHIVE_MODULES.DELIVERY);
    setArchiveLoading(false);
    if (!error) {
      setArchivingOrder(null);
      refreshOrders();
    } else {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al archivar",
        orderTitle: archivingOrder.client_name || archivingOrder.description || getOrderCode(archivingOrder),
        message: "No se pudo archivar la orden.",
      });
    }
  };

  const handleUnarchiveOrder = async (orderId) => {
    const { error } = await restoreOrder({ id: orderId }, ARCHIVE_MODULES.DELIVERY);
    if (!error) {
      refreshOrders();
    } else {
      notif.showActionNotification({
        type: "order_cancelled",
        label: "Error al restaurar",
        orderTitle: getOrderCode({ id: orderId }),
        message: "No se pudo restaurar la orden.",
      });
    }
  };

  const handleCloseOrderDetails = () => {
    if (!selectedOrder || drawerCloseTimerRef.current) return;
    setIsOrderDrawerClosing(true);
    drawerCloseTimerRef.current = window.setTimeout(() => {
      drawerCloseTimerRef.current = null;
      setSelectedOrder(null);
      setIsOrderDrawerClosing(false);
    }, 220);
  };

  const handleViewOrder = (order, triggerElement) => {
    prepareOrderDrawerOpen(triggerElement);
    setSelectedOrder(order);
    if (pendingNewAssignments[order.id]) {
      void newOrderAssignments.acknowledgeOrder(order.id);
    }
    if (returnedFromProduction[order.id]) {
      void supabase
        .rpc("acknowledge_delivery_rework_return", { p_order_id: order.id })
        .then(({ data, error }) => {
          if (error) {
            console.error("Error acknowledging returned production order:", error);
            return;
          }
          if (data) {
            setReturnedFromProduction((current) => {
              const next = { ...current };
              delete next[order.id];
              return next;
            });
          }
        });
    }
  };

  // Push / notification landing: ?orderId= (legacy ?order=) opens that order once the list is loaded.
  useOrderDeepLink({ orders, ready: !loading, openOrder: (order) => handleViewOrder(order, null) });

  const renderOrderCard = (order) => {
    const canDeliver = !order.is_archived_delivery
      && isOrderStatus(order.status, ORDER_STATUS.IN_COMPLETED)
      && isPaymentDeliveryEligible(order.payment_status);
    const canRestore = filterArchive === "archived"
      && canRestoreOrder(order, ARCHIVE_MODULES.DELIVERY, user?.id);
    const deliverBlocked = !order.is_archived_delivery
      && isOrderStatus(order.status, ORDER_STATUS.IN_COMPLETED)
      && !isPaymentDeliveryEligible(order.payment_status);
    const waitingForTermination = !order.is_archived_delivery
      && isOrderStatus(order.status, ORDER_STATUS.IN_TERMINATION);

    return (
      <article
        key={order.id}
        className={`pd-order-card pp-order-card dlv-order-card ${deliverBlocked ? "blocked" : ""}`}
        role="group"
        tabIndex={0}
        aria-label={`Abrir detalle de la orden ${getOrderCode(order)} de ${order.client_name || "cliente sin nombre"}`}
        aria-keyshortcuts="Enter Space"
        onClick={(event) => handleViewOrder(order, event.currentTarget)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          handleViewOrder(order, event.currentTarget);
        }}
      >
        <header className="pd-order-card-header pp-order-card-header dlv-order-card-header">
          <div className="pd-order-card-identity dlv-order-card-identity">
            <span className="pd-order-card-id">{getOrderCode(order)}</span>
            <span className="pd-order-card-date">
              <Icons.Calendar aria-hidden="true" />
              {formatOrderDate(order.delivery_date, "Por definir")}
            </span>
          </div>
          <div className="pd-order-card-badges pp-order-card-badges">
            {pendingNewAssignments[order.id] && <NewOrderBadge compact />}
            {returnedFromProduction[order.id] && (
              <span className="pd-returned-production-badge" role="status">Regresada de Producción</span>
            )}
            <StatusBadge status={order.status} className="pd-badge pp-badge" showDot={false} bordered order={order} />
            <PaymentBadge status={order.payment_status} className="pd-badge" bordered />
          </div>
        </header>

        <div className="pd-order-card-body dlv-order-card-body">
          <h3 title={order.client_name || undefined}>{order.client_name || "Cliente sin nombre"}</h3>
        </div>

        <div className="pp-order-card-fields dlv-order-card-fields">
          <div className="pp-order-card-field">
            <Icons.Users className="pp-order-card-icon" aria-hidden="true" />
            <div className="pp-order-card-field-content">
              <span className="pp-order-card-field-label">{getOrderOriginLabel(order)}</span>
              <strong className="pp-order-card-value" title={getSellerName(order, sellerDirectory)}>
                {getSellerName(order, sellerDirectory)}
              </strong>
            </div>
          </div>
          <div className="pp-order-card-field">
            <Icons.Package className="pp-order-card-icon" aria-hidden="true" />
            <div className="pp-order-card-field-content">
              <span className="pp-order-card-field-label">Tipo</span>
              {order.order_type === "orden 911" ? (
                <span className="acm-badge danger">911</span>
              ) : (
                <span className="acm-badge neutral">Normal</span>
              )}
            </div>
          </div>
        </div>

        {deliverBlocked && (
          <div className="pd-card-warning">
            <Icons.AlertCircle />
            Entrega bloqueada por pago pendiente
          </div>
        )}

        <footer className="pd-order-card-footer pp-order-card-footer">
          {!canRestore && (
            <button
              className="pd-card-main-btn pp-order-card-view dlv-order-card-primary"
              type="button"
              onClick={(event) => handleOpenDeliveryForm(event, order.id)}
              disabled={!canDeliver}
              title={deliverBlocked ? PAYMENT_DELIVERY_BLOCKED_MESSAGE : waitingForTermination ? TERMINATION_DELIVERY_WAIT_MESSAGE : "Registrar entrega"}
            >
              {waitingForTermination ? <Icons.Clock aria-hidden="true" /> : <Icons.Check />}
              {deliverBlocked ? "Entrega bloqueada" : waitingForTermination ? "En terminación" : "Registrar entrega"}
            </button>
          )}

          <div className="pp-order-card-action-buttons">
            <button
              className="table-action-btn view"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                handleViewOrder(order, event.currentTarget);
              }}
              title="Ver detalles"
              aria-label="Ver detalles"
            >
              <Icons.Eye aria-hidden="true" />
            </button>

            {canRestore && (
              <button
                className="table-action-btn unarchive"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  handleUnarchiveOrder(order.id);
                }}
                title="Restaurar orden"
                aria-label="Restaurar orden"
              >
                <Icons.Refresh aria-hidden="true" />
              </button>
            )}

            {canArchiveOrder(order, ARCHIVE_MODULES.DELIVERY, user?.id) && (
              <button
                className="table-action-btn archive"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  handleArchiveOrder(order);
                }}
                title="Archivar orden"
              aria-label="Archivar orden"
              >
                <Icons.Archive aria-hidden="true" />
              </button>
            )}
          </div>
        </footer>
      </article>
    );
  };

  const renderOrderList = (items, emptyTitle, emptySubtitle) => {
    if (loading) {
      return (
        <div className="pd-skeleton-grid">
          {[1, 2, 3, 4, 5, 6].map((item) => (
            <div key={item} className="pd-skeleton-card">
              <div className="pd-skeleton-line w40" />
              <div className="pd-skeleton-line w60" />
              <div className="pd-skeleton-line w80" />
              <div className="pd-skeleton-block" />
            </div>
          ))}
        </div>
      );
    }

    if (items.length === 0) {
      return (
        <div className="pd-empty">
          <div className="pd-empty-icon"><Icons.Package /></div>
          <div className="pd-empty-title">{emptyTitle}</div>
          <div className="pd-empty-sub">{emptySubtitle}</div>
        </div>
      );
    }

    return <div className="pd-orders-grid">{items.map((order) => renderOrderCard(order))}</div>;
  };

  return (
    <div className="pd-root dlv-root">
      <main className="pd-main">
        <header className="pd-topbar dlv-topbar">
          <div className="pd-topbar-left dlv-topbar-left">
            <img src={Logo} alt="Logo NeonPrint" className="pd-header-logo" />
            <div>
              <div className="pd-page-title">Entrega — {user?.user_metadata?.display_name || "Equipo de Entrega"}</div>
              <div className="pd-page-date">{new Date().toLocaleDateString("es-DO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
            </div>
          </div>
          <div className="pd-topbar-right dlv-topbar-right">
            <button className="ps-icon-btn" type="button" onClick={() => refreshOrders()} aria-label="Actualizar órdenes" title="Actualizar órdenes">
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
              onOpenOrder={(order) => handleViewOrder(order, null)}
            />
            <button className="ps-icon-btn pd-logout-btn" type="button" onClick={handleLogout} aria-label="Cerrar sesión" title="Cerrar sesión">
              <Icons.Logout />
            </button>
          </div>
        </header>

        <div className="pd-content dlv-content">
          <div className="pd-summary-grid dlv-summary-grid">
            {metrics.map((metric) => (
              <SummaryCard key={metric.label} {...metric} />
            ))}
          </div>

          <section className="dlv-workbench" aria-labelledby="dlv-workbench-title">
            <div className="dlv-workbench-heading">
              <div>
                <span className="pp-workbench-kicker">Bandeja de trabajo</span>
                <h2 id="dlv-workbench-title">Órdenes de entrega</h2>
              </div>
              <span className="pp-filters-count"><Icons.Clipboard /> {filteredOrders.length} resultado{filteredOrders.length === 1 ? "" : "s"}</span>
            </div>

            <div className="pp-filters dlv-filters">
              <label className="pp-filter-control pp-filter-search">
                <span className="pp-filter-search-icon"><Icons.Search /></span>
                <input
                  aria-label="Buscar órdenes de entrega"
                  placeholder="Buscar por cliente, factura, vendedor o descripción..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <FilterSelect
                icon={<Icons.FileText />}
                value={filterStatus}
                onChange={setFilterStatus}
                options={[
                  { value: "all", label: "Todos los estados" },
                  ...DELIVERY_STATUS_OPTIONS.map((status) => {
                    const config = getOrderStatusConfig(status);
                    return { value: status, label: config.label };
                  }),
                ]}
                placeholder="Todos los estados"
              />
              <FilterSelect
                icon={<Icons.Users />}
                value={filterClient}
                onChange={setFilterClient}
                options={[
                  { value: "all", label: "Todos los clientes" },
                  ...clients.map((client) => ({ value: client.id, label: client.name })),
                ]}
                placeholder="Todos los clientes"
              />
              <FilterSelect
                icon={<Icons.Archive />}
                value={filterArchive}
                onChange={setFilterArchive}
                options={[
                  { value: "active", label: "Activas" },
                  { value: "archived", label: "Archivadas" },
                ]}
                placeholder="Activas"
              />
              <FilterSelect
                icon={<Icons.AlertCircle />}
                value={filterOverdue}
                onChange={setFilterOverdue}
                options={[
                  { value: "all", label: "Todas las fechas de entrega" },
                  { value: "overdue", label: "Atrasadas" },
                ]}
                placeholder="Todas las fechas de entrega"
              />
            </div>

          </section>

          <div className="dlv-orders-container">
            <div className="dlv-workbench-body">
              {renderOrderList(
                paginatedOrders,
                "No se encontraron órdenes",
                "Ajusta los filtros o busca con otro término."
              )}
              <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} />
            </div>
          </div>
        </div>
      </main>

      <ArchiveOrderModal
        open={!!archivingOrder}
        onClose={() => setArchivingOrder(null)}
        onConfirm={handleConfirmArchiveOrder}
        order={archivingOrder}
        loading={archiveLoading}
      />

      <OrderDetailModal
        onClose={handleCloseOrderDetails}
        order={selectedOrder}
        onUpdateStatus={refreshOrders}
        onBlockedAction={notifyPartialPaymentBlocked}
        isClosing={isOrderDrawerClosing}
        triggerElementRef={drawerTriggerElementRef}
        openRegisterOnOpen={registerRequestOrderId !== null && registerRequestOrderId === selectedOrder?.id}
        onRegisterRequestConsumed={consumeRegisterRequest}
      />
    </div>
  );
}
