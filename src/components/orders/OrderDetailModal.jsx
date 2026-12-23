import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../supabaseClient";
import { getProfileName } from "../../services/profilesService";
import { Icons } from "../../utils/icons";
import {
  ORDER_STATUS,
  getFileNameFromUrl,
  isOrderStatusIn,
  toDisplayDate,
} from "../../utils/constants";
import { formatPhone } from "../../utils/clients";
import { getOrderFiles, getReferenceImages, hasAnyOrderAsset } from "../../utils/orderAssets";
import { resolveOrderAssetUrl } from "../../utils/fileAccess";
import { FlowTracker, FlowTrackerExternal } from "../FlowTracker";
import FileCard from "../FileCard";
import { PaymentBadge, StatusBadge as SharedStatusBadge } from "../ui/Badge";
import { Modal } from "./CreateOrderModal";
import OrderAssignmentAction from "./OrderAssignmentAction";
import OrderReviewCard from "./OrderReviewCard";
import { OrderReturnHandoffPanel } from "./OrderReturnHandoff";
import OrderParticipationTimeline from "./OrderParticipationTimeline";
import OrderTrackingLink from "./OrderTrackingLink";
import OrderVoucherPreview from "./OrderVoucherPreview";
import SalesOrderFiles from "./SalesOrderFiles";
import { getProductionFiles } from "../../utils/production";
import "./OrderDetailModal.css";
import { getOrderDescriptionText, MISSING_DESCRIPTION_SHORT_LABEL } from "../../utils/orderCompletion";

const ACTIVE_WORKFLOW_STATUSES_FOR_SELLER = [
  ORDER_STATUS.IN_DESIGN,
  ORDER_STATUS.IN_QUOTE,
  ORDER_STATUS.IN_PRODUCTION,
  ORDER_STATUS.IN_TERMINATION,
  ORDER_STATUS.IN_DELIVERED,
  ORDER_STATUS.IN_COMPLETED,
  ORDER_STATUS.CANCELLED,
];

const isReturnedOrder = (order) => {
  if (!order || !order.return_reason) return false;
  const validStatuses = order.order_design_type === "EXTERNAL_DESING"
    ? [ORDER_STATUS.PENDING]
    : [ORDER_STATUS.IN_DESIGN];
  return isOrderStatusIn(order.status, validStatuses);
};

const getPreviewAssetKey = (url) => `preview:${url}`;
const getReferenceAssetKey = (url, index) => `reference:${index}:${url}`;

function StatusBadge({ status, type = "status", order = null }) {
  if (type === "payment") {
    return <PaymentBadge status={status} className="ps-badge" bordered />;
  }
  return <SharedStatusBadge status={status} className="ps-badge" showDot bordered order={order} />;
}

function ReturnedBadge({ compact = false }) {
  return (
    <span className={`ps-returned-badge${compact ? " compact" : ""}`} title="Orden devuelta desde caja">
      Devuelta
    </span>
  );
}

function ContinuousDetail({ children, files, history }) {
  return <>{children}{files}{history}</>;
}

export default function OrderDetailModal({
  open,
  onClose,
  order,
  user,
  responsibleName,
  designerName: designerNameProp,
  onSendToDesigner,
  onSendToQuotation,
  primaryActionLabel,
  showPrimaryAction = true,
  pendingReview = null,
  onAcknowledgeReview,
  reviewAcknowledging = false,
  reviewError = "",
  returnHandoff = null,
  returnHistory = [],
  onReturnToCashier,
  adminIntervention = null,
  adminActions = null,
  productionAction = null,
  detailSections = ContinuousDetail,
  showDeliveryConfirmation = false,
  closeOnBackdrop = true,
  closeOnEscape = true,
  // "designer" shows the order in the Designer's side drawer (Sales). Other screens keep the centered modal.
  appearance = "default",
}) {
  const DetailSections = detailSections;
  const designerLook = appearance === "designer";
  const [drawerClosing, setDrawerClosing] = useState(false);
  const drawerCloseTimeoutRef = useRef(null);
  const hasOrder = Boolean(order);
  const created = hasOrder ? new Date(order.created_at).toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" }) : "";
  const orderFileUrls = getOrderFiles(order);
  const referenceImageUrls = useMemo(() => getReferenceImages(order), [order]);
  const hasAssets = hasAnyOrderAsset(order);
  const [designerName, setDesignerName] = useState("");
  const [resolvedAssetUrls, setResolvedAssetUrls] = useState({});
  const [assetResolutionErrors, setAssetResolutionErrors] = useState({});
  const [deliveryConfirmation, setDeliveryConfirmation] = useState(null);
  const [deliveryConfirmationLoading, setDeliveryConfirmationLoading] = useState(false);
  const [deliveryConfirmationError, setDeliveryConfirmationError] = useState("");
  const [deliveryConfirmationRefreshKey, setDeliveryConfirmationRefreshKey] = useState(0);
  const referenceImagesKey = referenceImageUrls.join("\u001f");

  useEffect(() => {
    if (designerNameProp) {
      setDesignerName(designerNameProp);
      return;
    }

    if (!order?.designer_id) {
      setDesignerName("");
      return;
    }

    let active = true;
    setDesignerName("");
    getProfileName(order.designer_id)
      .then(({ data }) => {
        if (active) setDesignerName(data?.name || "");
      })
      .catch(() => {
        if (active) setDesignerName("");
      });
    return () => { active = false; };
  }, [designerNameProp, order?.designer_id]);

  useEffect(() => {
    if (!open || !order?.id) {
      setResolvedAssetUrls({});
      setAssetResolutionErrors({});
      return undefined;
    }

    const assets = [
      ...(order.preview_image ? [{ key: getPreviewAssetKey(order.preview_image), url: order.preview_image }] : []),
      ...referenceImageUrls.map((url, index) => ({
        key: getReferenceAssetKey(url, index),
        url,
      })),
    ];
    let active = true;

    setResolvedAssetUrls({});
    setAssetResolutionErrors({});

    assets.forEach(({ key, url }) => {
      resolveOrderAssetUrl(url)
        .then((resolvedUrl) => {
          if (!active) return;
          setResolvedAssetUrls((current) => ({ ...current, [key]: resolvedUrl }));
        })
        .catch(() => {
          if (!active) return;
          setAssetResolutionErrors((current) => ({ ...current, [key]: true }));
        });
    });

    return () => {
      active = false;
    };
  }, [open, order?.id, order?.preview_image, referenceImageUrls, referenceImagesKey]);

  useEffect(() => {
    if (!showDeliveryConfirmation || !open || !order?.id) {
      setDeliveryConfirmation(null);
      setDeliveryConfirmationLoading(false);
      setDeliveryConfirmationError("");
      return undefined;
    }

    let active = true;
    setDeliveryConfirmation(null);
    setDeliveryConfirmationLoading(true);
    setDeliveryConfirmationError("");
    supabase
      .from("delivery_confirmations")
      .select("order_id,assigned_delivery_id,executor_type,executor_name,delivery_comment,confirmed_by,confirmed_at,updated_at")
      .eq("order_id", order.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setDeliveryConfirmationError("No se pudo cargar la confirmación de entrega.");
          return;
        }
        setDeliveryConfirmation(data || null);
      })
      .catch(() => {
        if (active) setDeliveryConfirmationError("No se pudo cargar la confirmación de entrega.");
      })
      .finally(() => {
        if (active) setDeliveryConfirmationLoading(false);
      });

    return () => {
      active = false;
    };
  }, [showDeliveryConfirmation, open, order?.id, deliveryConfirmationRefreshKey]);

  useEffect(() => {
    if (open) setDrawerClosing(false);
  }, [open, order?.id]);

  useEffect(() => () => window.clearTimeout(drawerCloseTimeoutRef.current), []);

  if (!hasOrder) return null;

  const isExternalDesign = order.order_design_type === "EXTERNAL_DESING";
  const isReturningToCashier = Boolean(returnHandoff && !returnHandoff.responded_at);
  const primaryActionHandler = isReturningToCashier ? () => onReturnToCashier?.(returnHandoff) : (isExternalDesign ? onSendToQuotation : onSendToDesigner);
  const primaryLabel = isReturningToCashier ? "Regresar a Caja" : (primaryActionLabel || (isExternalDesign ? "Enviar a Caja" : "Enviar a Diseño"));
  const runPrimaryAction = () => primaryActionHandler?.(order);
  const shouldShowPrimaryAction = showPrimaryAction
    && (isReturningToCashier || !isOrderStatusIn(order.status, ACTIVE_WORKFLOW_STATUSES_FOR_SELLER));
  const displayResponsibleName = responsibleName || user?.displayName || "---";
  const legacyDeliveryNote = !deliveryConfirmation ? String(order.delivery_note || "").trim() : "";
  const visibleDeliveryConfirmation = deliveryConfirmation || legacyDeliveryNote;

  const information = (
      <div className="order-detail-content-grid">
        <div className="order-detail-column">
          <div className="order-detail-section" style={{
            background: "var(--surface)",
            padding: 20,
            marginBottom: 18,
          }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 14, marginBottom: 16 }}>
              <div style={{
                width: 50, height: 50,
                borderRadius: "50%",
                background: "var(--primary)",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "#fff", fontSize: 18, fontWeight: 700,
                flexShrink: 0,
                letterSpacing: "0.02em"
              }}>
                {order.client_name?.split(" ").slice(0, 2).map(n => n.charAt(0)?.toUpperCase()).join("") || "?"}
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 16, fontWeight: 700, color: "var(--text)", margin: 0, marginBottom: 5 }}>
                  {order.client_name}
                </p>
                {order.client_contact && (
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "4px 10px",
                    background: "var(--surface-alt)",
                    border: "1px solid var(--border)",
                    borderRadius: 20,
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text)"
                  }}>
                    <Icons.Phone />{order.client_contact}
                  </span>
                )}
              </div>
            </div>

            <div style={{ paddingTop: 14, borderTop: "1px solid var(--border)" }}>
              <p style={{
                fontSize: 11, fontWeight: 700, color: "#1E40AF",
                textTransform: "uppercase", letterSpacing: "0.07em",
                margin: "0 0 10px 0",
                display: "flex", alignItems: "center", gap: 6
              }}>
                <Icons.FileText /> Descripción de la orden
              </p>
              <p style={{ fontSize: 13, color: "var(--text)", fontWeight: 600, lineHeight: 1.6, margin: 0 }}>
                {getOrderDescriptionText(order)}
              </p>
            </div>
          </div>

          <OrderReviewCard
            pendingReview={pendingReview}
            onAcknowledge={onAcknowledgeReview}
            acknowledging={reviewAcknowledging}
            error={reviewError}
          />

          <div className="order-detail-section" style={{
            background: "var(--surface)",
            padding: 20,
            marginBottom: 18
          }}>
            <p style={{
              fontSize: 11, fontWeight: 700, color: "#1E40AF",
              textTransform: "uppercase", letterSpacing: "0.07em",
              marginBottom: 14, margin: "0 0 14px 0",
              display: "flex", alignItems: "center", gap: 6
            }}><Icons.Clipboard /> Especificaciones</p>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { label: "Material", value: order.material, icon: <Icons.Paintbrush /> },
                { label: "Tipo de terminación", value: order.termination_type || "---", icon: <Icons.Check /> },
                { label: "Tipo de orden", value: order.order_type, icon: <Icons.Package /> },
                { label: "Núm. Facturación", value: order.invoice_number || "---", icon: <Icons.FileText /> },
                {
                  label: "Diseño",
                  value: order.order_design_type === "INTERNAL_DESING" ? "Diseño interno" :
                    order.order_design_type === "EXTERNAL_DESING" ? "Diseño externo" : "---",
                  icon: <Icons.Edit />
                },
                { label: "Fecha entrega", value: order.delivery_date || "Indefinida", icon: <Icons.Calendar /> },
              ].map((item, index) => (
                <div key={item.label} style={{
                  display: "grid", gridTemplateColumns: "28px 1fr auto",
                  gap: 10, alignItems: "center", paddingBottom: 11,
                  borderBottom: index < 5 ? "1px solid var(--border)" : "none"
                }}>
                  <div style={{ color: "var(--pink)" }}>{item.icon}</div>
                  <div>
                    <p style={{ fontSize: 11, color: "var(--pink)", margin: "0 0 3px 0", fontWeight: 600 }}>
                      {item.label}
                    </p>
                    <p style={{ fontSize: 13, color: "var(--text)", margin: 0, fontWeight: 600 }}>
                      {item.value}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="order-detail-column">
          <div className="order-detail-section" style={{
            background: "var(--surface)",
            padding: 20,
            marginBottom: 18,
          }}>
            <p style={{
              fontSize: 11, fontWeight: 700, color: "#1E40AF",
              textTransform: "uppercase", letterSpacing: "0.07em",
              marginBottom: 14,
              display: "flex", alignItems: "center", gap: 6
            }}><Icons.CheckCircle /> Estado & Pago</p>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <p style={{ fontSize: 11, color: "#1E40AF", margin: "0 0 7px 0", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                  <Icons.Check /> ESTADO ACTUAL
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <StatusBadge status={order.status} order={order} />
                  {isReturnedOrder(order) && <ReturnedBadge />}
                </div>
              </div>

              <div>
                <p style={{ fontSize: 11, color: "#1E40AF", margin: "0 0 7px 0", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                  <Icons.Money /> ESTADO DE PAGO
                </p>
                <StatusBadge status={order.payment_status} type="payment" />
              </div>

              {isReturnedOrder(order) && (
                <div style={{
                  background: "rgba(245, 158, 11, 0.12)",
                  border: "1px solid rgba(245, 158, 11, 0.18)",
                  borderRadius: "var(--radius-md)",
                  padding: 14,
                }}>
                  <p style={{ fontSize: 11, color: "#b45309", margin: "0 0 6px 0", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    Orden devuelta
                  </p>
                  <p style={{ fontSize: 13, color: "#92400e", margin: 0, lineHeight: 1.55 }}>
                    {order.return_reason}
                  </p>
                </div>
              )}
              <OrderReturnHandoffPanel incomingHandoff={returnHandoff} history={returnHistory} />
            </div>

            {shouldShowPrimaryAction && (
              <div style={{ marginTop: 16 }}>
                <OrderAssignmentAction
                  order={order}
                  label={primaryLabel}
                  onClick={primaryActionHandler}
                  bare
                />
              </div>
            )}
          </div>

          {showDeliveryConfirmation && (deliveryConfirmationLoading || deliveryConfirmationError || visibleDeliveryConfirmation) && (
            <div className="order-detail-section" style={{
              background: "var(--surface)",
              padding: 16,
              marginBottom: 18,
            }}>
              <p style={{
                fontSize: 11, fontWeight: 700, color: "#1E40AF",
                textTransform: "uppercase", letterSpacing: "0.07em",
                margin: "0 0 12px 0", display: "flex", alignItems: "center", gap: 6,
              }}><Icons.CheckCircle /> Confirmación de entrega</p>
              {deliveryConfirmationLoading ? (
                <p role="status" style={{ fontSize: 13, color: "var(--text-sub)", margin: 0 }}>Cargando confirmación de entrega…</p>
              ) : deliveryConfirmationError ? (
                <div role="alert" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <p style={{ fontSize: 13, color: "var(--text-sub)", margin: 0 }}>{deliveryConfirmationError}</p>
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    onClick={() => setDeliveryConfirmationRefreshKey((current) => current + 1)}
                  >
                    Reintentar
                  </button>
                </div>
              ) : deliveryConfirmation ? (
                <div style={{ display: "grid", gap: 10 }}>
                  <div>
                    <p style={{ fontSize: 11, color: "var(--pink)", margin: "0 0 3px 0", fontWeight: 600 }}>ENTREGÓ</p>
                    <p style={{ fontSize: 13, color: "var(--text)", margin: 0, fontWeight: 600 }}>{deliveryConfirmation.executor_name}</p>
                  </div>
                  <div>
                    <p style={{ fontSize: 11, color: "var(--pink)", margin: "0 0 3px 0", fontWeight: 600 }}>CONFIRMADA</p>
                    <p style={{ fontSize: 13, color: "var(--text)", margin: 0, fontWeight: 600 }}>
                      {new Date(deliveryConfirmation.confirmed_at).toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                  </div>
                  {deliveryConfirmation.delivery_comment && (
                    <div>
                      <p style={{ fontSize: 11, color: "var(--pink)", margin: "0 0 3px 0", fontWeight: 600 }}>COMENTARIO DE ENTREGA</p>
                      <p style={{ fontSize: 13, color: "var(--text)", margin: 0, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{deliveryConfirmation.delivery_comment}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <p style={{ fontSize: 11, color: "var(--pink)", margin: "0 0 3px 0", fontWeight: 600 }}>COMENTARIO DE ENTREGA (REGISTRO HISTÓRICO)</p>
                  <p style={{ fontSize: 13, color: "var(--text)", margin: 0, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{legacyDeliveryNote}</p>
                </div>
              )}
            </div>
          )}

          <div className="order-detail-section" style={{
            background: "var(--surface)",
            padding: 16,  
            marginBottom: 18
          }}>
            <p style={{
              fontSize: 11, fontWeight: 700, color: "#1E40AF",
              textTransform: "uppercase", letterSpacing: "0.07em",
              marginBottom: 12,
              display: "flex", alignItems: "center", gap: 6
            }}><Icons.Clipboard /> Información del Sistema</p>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {(() => {
                const items = [
                  { label: "ID Orden", value: order.id?.slice(0, 8), icon: <Icons.Clipboard /> },
                  { label: "Creada", value: created, icon: <Icons.Clock /> },
                  { label: "Responsable", value: displayResponsibleName, icon: <Icons.User /> },
                  ...(order.designer_id ? [{ label: "Diseñador", value: designerName || "Asignado", icon: <Icons.Edit /> }] : []),
                ];
                return items.map((item, index) => (
                  <div key={item.label} style={{
                    display: "grid", gridTemplateColumns: "28px 1fr",
                    gap: 10, alignItems: "center", paddingBottom: 11,
                    borderBottom: index < items.length - 1 ? "1px solid var(--border)" : "none"
                  }}>
                    <div style={{ color: "var(--pink)" }}>{item.icon}</div>
                    <div>
                      <p style={{ fontSize: 11, color: "var(--pink)", margin: "0 0 3px 0", fontWeight: 600 }}>
                        {item.label}
                      </p>
                      <p style={{ fontSize: 13, color: "var(--text)", margin: 0, fontWeight: 600 }}>
                        {item.value}
                      </p>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>

          <div className="order-detail-section" style={{
            background: "var(--surface)",
            padding: 16,
            marginBottom: 18
          }}>
            <p style={{
              fontSize: 11, fontWeight: 700, color: "#1E40AF",
              textTransform: "uppercase", letterSpacing: "0.07em",
              marginBottom: 12, display: "flex", alignItems: "center", gap: 8
            }}>
              <Icons.ExternalLink /> Link de Seguimiento
            </p>

            <OrderTrackingLink orderId={order.id} trackingToken={order.tracking_token} />
          </div>
        </div>
      </div>
  );

  const referenceImagesBlock = referenceImageUrls.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <p style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                <Icons.Image /> Imágenes de referencia
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                {referenceImageUrls.map((url, index) => {
                  const referenceKey = getReferenceAssetKey(url, index);
                  const referenceUrl = resolvedAssetUrls[referenceKey];
                  const referenceUnavailable = assetResolutionErrors[referenceKey];

                  return referenceUrl ? (
                    <a key={referenceKey} href={referenceUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "none", flex: "0 0 auto" }}>
                      <img
                        src={referenceUrl}
                        alt={`Ref ${index + 1}`}
                        style={{
                          width: 120,
                          height: 120,
                          objectFit: "cover",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border)",
                          cursor: "pointer",
                          transition: "transform 0.2s, box-shadow 0.2s",
                        }}
                        onMouseEnter={(event) => { event.target.style.transform = "scale(1.05)"; event.target.style.boxShadow = "0 4px 16px rgba(0,0,0,0.15)"; }}
                        onMouseLeave={(event) => { event.target.style.transform = "scale(1)"; event.target.style.boxShadow = "none"; }}
                      />
                    </a>
                  ) : (
                    <div key={referenceKey} className="order-detail-img-loading" style={{ width: 120, height: 120 }}>
                      {!referenceUnavailable && <span className="ps-btn-spinner" />}
                      {referenceUnavailable ? "No disponible" : "Cargando..."}
                    </div>
                  );
                })}
              </div>
            </div>
          );

  const filesBody = hasAssets && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: order.preview_image && orderFileUrls.length > 0 ? "1fr 1fr" : "1fr", gap: 16 }}>
            {order.preview_image && (() => {
              const previewKey = getPreviewAssetKey(order.preview_image);
              const previewUrl = resolvedAssetUrls[previewKey];
              const previewUnavailable = assetResolutionErrors[previewKey];

              return (
              <div>
                <p style={{ fontSize: 12, fontWeight: 600, color: "var(--pink)", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                  <Icons.Eye /> Imagen de orden de trabajo
                </p>
                {previewUrl ? (
                  <a href={previewUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                    <img
                      src={previewUrl}
                      alt="Imagen de orden de trabajo"
                      style={{
                        width: "100%",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--border)",
                        cursor: "pointer",
                        transition: "transform 0.2s, box-shadow 0.2s",
                      }}
                      onMouseEnter={(event) => { event.target.style.transform = "scale(1.02)"; event.target.style.boxShadow = "0 8px 24px rgba(0,0,0,0.12)"; }}
                      onMouseLeave={(event) => { event.target.style.transform = "scale(1)"; event.target.style.boxShadow = "none"; }}
                    />
                  </a>
                ) : (
                  <div className="order-detail-img-loading" style={{ height: 120 }}>
                    {!previewUnavailable && <span className="ps-btn-spinner" />}
                    {previewUnavailable ? "Imagen no disponible" : "Cargando imagen..."}
                  </div>
                )}
              </div>
              );
            })()}

            {orderFileUrls.length > 0 && (
              <div>
                <p style={{ fontSize: 12, fontWeight: 600, color: "#1E40AF", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                  <Icons.Brush /> Diseño del cliente
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {orderFileUrls.map((url, index) => {
                    const productionFile = (order.order_production_files || []).find((file) => (
                      (file?.url || file?.file_url) === url
                    ));
                    const physicalName = productionFile?.filename || getFileNameFromUrl(url);
                    const referenceName = String(productionFile?.public_label ?? "").trim();
                    return (
                      <FileCard
                        key={`${url}-${index}`}
                        name={physicalName}
                        referenceName={referenceName}
                        nameTitle={referenceName || undefined}
                        url={url}
                        secondaryText={order.order_design_type === "INTERNAL_DESING" ? "Diseño interno" : order.order_design_type === "EXTERNAL_DESING" ? "Diseño externo" : ""}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          {referenceImagesBlock}
        </>
  );

  const files = hasAssets && (
        <div className="order-detail-section" style={{
          background: "var(--surface)",
          padding: 20,
        }}>
          <p style={{
            fontSize: 11, fontWeight: 700, color: "#1E40AF",
            textTransform: "uppercase", letterSpacing: "0.07em",
            marginBottom: 16,
            display: "flex", alignItems: "center", gap: 8
          }}>
            <Icons.Paperclip /> Archivos Adjuntos
          </p>
          {filesBody}
        </div>
  );

  if (designerLook) {
    const handleDrawerClose = () => {
      if (drawerClosing) return;
      setDrawerClosing(true);
      // Same timing as the Designer drawer: keep it mounted past its 200 ms closing animation.
      drawerCloseTimeoutRef.current = window.setTimeout(() => {
        setDrawerClosing(false);
        onClose?.();
      }, 280);
    };
    const infoRow = (Icon, label, value) => (
      <div className="designer-order-modal__info-row">
        <Icon />
        <div><span>{label}</span>{value}</div>
      </div>
    );
    const deliveryDate = order.delivery_date ? toDisplayDate(order.delivery_date) : null;
    const deliveryLabel = deliveryDate && !Number.isNaN(deliveryDate.getTime())
      ? deliveryDate.toLocaleDateString("es-DO")
      : "Por definir";
    // Sales only sees production files. Keep the references available in the operational view.
    const productionFiles = getProductionFiles(order);
    const displayedUrls = new Set([...productionFiles.map(file => file.url), ...referenceImageUrls]);
    const otherFiles = adminActions ? [...new Set(orderFileUrls)].filter(url => !displayedUrls.has(url)) : [];
    const fileCount = productionFiles.length + otherFiles.length + (adminActions ? referenceImageUrls.length : 0);
    const returned = isReturnedOrder(order);

    const designerInformation = (
      <>
        {order.preview_image && <OrderVoucherPreview order={order} title="Voucher" className="ps-sales-detail-voucher" />}
        <div className="designer-order-modal__content-grid">
          <div className="designer-order-modal__card">
            <div className="designer-order-modal__card-title">
              <Icons.User />
              <h4>Información del Cliente</h4>
            </div>
            <div className="designer-order-modal__rows">
              {infoRow(Icons.User, "Cliente", <strong>{order.client_name || "No especificado"}</strong>)}
              {infoRow(Icons.Phone, "Teléfono", order.client_contact ? (
                <a href={`https://wa.me/${order.client_contact.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="pd-whatsapp-btn">
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                  {formatPhone(order.client_contact)}
                </a>
              ) : <strong>No especificado</strong>)}
              {infoRow(Icons.Package, "Tipo de Orden", <strong>{order.order_type === "orden 911" ? "⚡ 911 - Urgente" : "Normal"}</strong>)}
              {infoRow(Icons.Calendar, "Fecha de Creación", <strong>{created}</strong>)}
              {infoRow(Icons.FileText, "Núm. Facturación", <strong>{order.invoice_number || (order.invoice_assignment_mode === "cashier" ? "Lo asigna Caja" : "No especificado")}</strong>)}
            </div>
          </div>

          <div className="designer-order-modal__card">
            <div className="designer-order-modal__card-title">
              <Icons.Clipboard />
              <h4>Trabajo</h4>
              {returned && <ReturnedBadge />}
            </div>
            <div className="designer-order-modal__rows">
              {infoRow(Icons.FileText, "Descripción", <strong>{getOrderDescriptionText(order, MISSING_DESCRIPTION_SHORT_LABEL)}</strong>)}
              {infoRow(Icons.Package, "Material", <strong>{order.material || "No especificado"}</strong>)}
              {infoRow(Icons.Package, "Terminación", <strong>{order.termination_type || "No especificada"}</strong>)}
              {infoRow(Icons.Calendar, "Fecha de entrega", <strong>{deliveryLabel}</strong>)}
              {infoRow(Icons.Money, "Pago", <strong><PaymentBadge status={order.payment_status} className="acm-badge" bordered /></strong>)}
              {order.designer_id && infoRow(Icons.Brush, "Diseñador", <strong>{designerName || "Asignado"}</strong>)}
            </div>
          </div>
        </div>

        <OrderReviewCard
          pendingReview={pendingReview}
          onAcknowledge={onAcknowledgeReview}
          acknowledging={reviewAcknowledging}
          error={reviewError}
        />

        {returned && !returnHandoff?.return_reason && (
          <div className="designer-order-modal__card">
            <div className="designer-order-modal__card-title">
              <Icons.X />
              <h4>Motivo de devolución</h4>
            </div>
            <div className="pd-return-note">
              <p>{order.return_reason}</p>
            </div>
          </div>
        )}
        <OrderReturnHandoffPanel incomingHandoff={returnHandoff} history={returnHistory} />
      </>
    );

    const designerFiles = (
      <section className="designer-order-modal__card" aria-labelledby={`order-${order.id}-files-title`}>
        <div className="designer-order-modal__card-title">
          <Icons.Paperclip />
          <h4 id={`order-${order.id}-files-title`}>Archivos adjuntos</h4>
        </div>
        <SalesOrderFiles order={order} />
        {otherFiles.length > 0 && (
          <div className="sa-op-other-files">
            <h4>Otros adjuntos</h4>
            {otherFiles.map(url => {
              const file = order.order_production_files?.find(item => (item?.url || item?.file_url) === url);
              return <FileCard key={url} url={url} name={file?.filename || getFileNameFromUrl(url)} referenceName={file?.public_label} />;
            })}
          </div>
        )}
        {adminActions && referenceImagesBlock}
      </section>
    );

    const canRunPrimary = shouldShowPrimaryAction && Boolean(primaryActionHandler);

    return (
      <Modal
        open={open}
        onClose={handleDrawerClose}
        title={(
          <>
            <span className="designer-order-detail-title-label">Orden #{order.id?.slice(0, 8).toUpperCase()}</span>
            <span role="group" aria-label="Estado actual de la orden">
              <SharedStatusBadge status={order.status} className="acm-badge" bordered order={order} />
            </span>
          </>
        )}
        headerActions={(
          <OrderTrackingLink
            orderId={order.id}
            trackingToken={order.tracking_token}
            compact
            compactLabel="Link de seguimiento"
          />
        )}
        footer={(canRunPrimary || productionAction) ? (
          <div className="designer-order-modal__footer">
            {canRunPrimary && (
              <button
                type="button"
                className="designer-order-modal__button designer-order-modal__button--quotation"
                onClick={runPrimaryAction}
              >
                <Icons.Send aria-hidden="true" />
                {primaryLabel}
              </button>
            )}
            {productionAction}
          </div>
        ) : null}
        wide
        stickyHeader
        hideStripe
        closeOnBackdrop={closeOnBackdrop}
        closeOnEscape={closeOnEscape}
        className={`designer-order-detail-drawer${adminActions ? " sa-op-drawer" : ""}${drawerClosing ? " is-closing" : ""}`}
        overlayClassName={`designer-order-detail-drawer-overlay${drawerClosing ? " is-closing" : ""}`}
      >
        <section className="designer-order-detail-view" aria-label="Detalles de la orden">
          <div className="designer-order-modal">
            <div className="designer-order-modal__body">
              {adminIntervention}
              <DetailSections
                key={order.id}
                order={order}
                management={adminActions}
                designerName={designerName}
                returned={isReturningToCashier || returned}
                canAssign={canRunPrimary}
                canSendToProduction={Boolean(productionAction)}
                onRunPrimary={runPrimaryAction}
                fileCount={fileCount}
                flow={(
                  <section className="designer-order-modal__flow-section" aria-label="Progreso de la orden">
                    <div className="designer-order-modal__flow" tabIndex={0} aria-label="Etapas de la orden">
                      {isExternalDesign ? <FlowTrackerExternal status={order.status} /> : <FlowTracker status={order.status} />}
                    </div>
                  </section>
                )}
                files={designerFiles}
                history={<OrderParticipationTimeline orderId={order.id} sectionClassName="designer-order-modal__history" />}
              >
                {designerInformation}
              </DetailSections>
            </div>
          </div>
        </section>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Orden #${order.id?.slice(0, 8).toUpperCase()}`}
      wide
      className="order-detail-modal"
      closeOnBackdrop={closeOnBackdrop}
      closeOnEscape={closeOnEscape}
      hideStripe
      stickyHeader
      overlayClassName="order-detail-modal-overlay"
    >
      <div className="order-detail-shell">
        <div className="order-detail-flow" role="region" aria-label="Progreso de la orden" tabIndex={0}>
          {isExternalDesign ? (
            <FlowTrackerExternal status={order.status} />
          ) : (
            <FlowTracker status={order.status} />
          )}
        </div>

        {(adminActions || productionAction) && (
          <section className="order-detail-actions-panel" aria-label="Acciones de la orden">
            <div className="order-detail-actions-copy">
              <strong>Acciones de la orden</strong>
              <span>Gestiona esta orden sin volver al listado.</span>
            </div>
            {productionAction}
            {adminActions}
          </section>
        )}

        {adminIntervention}
        <DetailSections
          key={order.id}
          order={order}
          designerName={designerName}
          returned={isReturningToCashier || isReturnedOrder(order)}
          canAssign={shouldShowPrimaryAction && Boolean(primaryActionHandler)}
          canSendToProduction={Boolean(productionAction)}
          onRunPrimary={runPrimaryAction}
          files={files}
          history={<OrderParticipationTimeline orderId={order.id} />}
        >
          {information}
        </DetailSections>
      </div>
    </Modal>
  );
}
