import { useEffect, useMemo, useState } from "react";
import { Icons } from "../../utils/icons";
import { PAYMENT_STATUS, getPaymentStatusLabel } from "../../utils/constants";
import { getAdminActionPresentation, getAdminReasonOptions, getAdminTargetSelector } from "../../utils/adminActionPresentation";
import { toUserMessage } from "../../utils/userFacingError";
import "./AdminAdvancedActionModal.css";

const getUserDisplayName = (profile) => profile?.name || profile?.email || "Usuario";
const RESPONSIBLE_FIELD = { quote: "quote_id", seller: "seller_id", designer: "designer_id", delivery: "delivery_id" };
const BLOCK_ACTIONS = ["block_order", "update_block"];
const MOVE_HINTS = {
  return_to_quote: "La orden regresará a Caja con sus archivos y el responsable actual.",
  return_to_design: "La orden regresará a Diseño con sus archivos y el diseñador actual.",
  return_to_production: "Los archivos que estaban en Terminación volverán a Producción con sus mismos responsables.",
  return_to_termination: "Los archivos volverán a Terminación y se quitará el responsable de Entrega.",
  mark_delivered: "La orden pasará a Entregada.",
  return_to_completed: "La orden volverá a Completada.",
};
const toLocalDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function AdminAdvancedActionModal({
  open,
  actionKey,
  action = null,
  order,
  profiles = [],
  currentUserId = null,
  onConfirm,
  onClose,
}) {
  const [targetUserId, setTargetUserId] = useState("");
  const [reasonCategory, setReasonCategory] = useState("workflow_correction");
  const [reasonDetail, setReasonDetail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [ownerId, setOwnerId] = useState("");
  const [expectedResolutionAt, setExpectedResolutionAt] = useState("");
  const [orderType, setOrderType] = useState("orden normal");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");

  const orderId = order?.id;
  const targetRole = action?.requirements?.target_role;
  const paymentStatuses = action?.requirements?.payment_statuses || [];
  const activeProfiles = useMemo(() => profiles.filter((profile) => profile.employment_status !== false && !profile.deleted_at), [profiles]);
  const targetUsers = useMemo(() => activeProfiles.filter((profile) => profile.role === targetRole), [activeProfiles, targetRole]);

  useEffect(() => {
    if (!open || !order) return;
    setTargetUserId(order[RESPONSIBLE_FIELD[targetRole]] || "");
    setReasonCategory("workflow_correction");
    setReasonDetail("");
    setOwnerId(order.blocked_owner_id || currentUserId || "");
    setExpectedResolutionAt(toLocalDateTime(order.blocked_expected_resolution_at));
    setOrderType(order.order_type === "orden 911" ? "orden 911" : "orden normal");
    setPaymentStatus(paymentStatuses.length === 1 ? paymentStatuses[0] : "");
    setInvoiceNumber(order.invoice_number || "");
    setError("");
    setSubmitting(false);
    // The form belongs to one order and one action: a background refresh of the same order must not erase what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, actionKey, orderId, currentUserId]);

  if (!open || !actionKey) return null;

  const { title } = getAdminActionPresentation(action || { key: actionKey });
  const selectorConfig = getAdminTargetSelector(action || { key: actionKey });
  const showReason = action?.requires_reason !== false;
  const reasonMinLength = action?.reason_min_length || 10;
  const reasonOptions = getAdminReasonOptions(action || { key: actionKey });
  const needsInvoice = actionKey === "register_payment" && paymentStatus !== PAYMENT_STATUS.PENDING;

  const handleSubmit = async () => {
    setError("");

    if (selectorConfig && !selectorConfig.optional && !targetUserId) {
      return setError(`Selecciona: ${selectorConfig.label}.`);
    }
    if (showReason) {
      if (!reasonCategory) return setError("Selecciona una categoría del motivo.");
      if (reasonDetail.trim().length < reasonMinLength) return setError(`Explica el motivo con al menos ${reasonMinLength} caracteres.`);
    }
    if (BLOCK_ACTIONS.includes(actionKey) && !ownerId) {
      return setError("Selecciona un responsable para resolver el bloqueo.");
    }
    if (BLOCK_ACTIONS.includes(actionKey) && !expectedResolutionAt) {
      return setError("Indica una fecha estimada de resolución.");
    }
    if (actionKey === "register_payment") {
      if (!paymentStatus) return setError("Selecciona el estado del pago.");
      if (needsInvoice && !invoiceNumber.trim()) return setError("Escribe el código de facturación.");
    }

    const payload = { target_user_id: targetUserId || null };
    if (BLOCK_ACTIONS.includes(actionKey)) {
      payload.owner_id = ownerId;
      payload.expected_resolution_at = new Date(expectedResolutionAt).toISOString();
    }
    if (actionKey === "set_priority") payload.order_type = orderType;
    if (actionKey === "register_payment") {
      payload.payment_status = paymentStatus;
      payload.invoice_number = invoiceNumber.trim();
    }

    setSubmitting(true);
    try {
      await onConfirm({
        action: actionKey,
        targetUserId: targetUserId || null,
        reasonCategory: showReason ? reasonCategory : "workflow_correction",
        reasonDetail: showReason ? reasonDetail.trim() : "Acción de Administración desde el detalle de la orden.",
        expectedUpdatedAt: order.updated_at,
        payload,
      });
    } catch (err) {
      setError(toUserMessage(err, "Error al ejecutar la acción.", { context: "AdminAdvancedActionModal" }).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="aam-overlay" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="aam-modal" role="dialog" aria-modal="true" aria-labelledby="aam-title">
        <header className="aam-header">
          <div>
            <h2 id="aam-title">{title}</h2>
            <p>Orden #{order?.order_number || order?.order_code || order?.id?.slice(0, 8).toUpperCase()}</p>
          </div>
          <button className="aam-close-button" type="button" onClick={onClose} aria-label="Cerrar">
            <Icons.Close />
          </button>
        </header>

        <div className="aam-body">
          {BLOCK_ACTIONS.includes(actionKey) && (
            <div className="aam-reason-grid aam-body-section">
              <label className="aam-field">
                <span>Responsable de resolver</span>
                <div className="aam-select-wrap">
                  <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)} disabled={submitting}>
                    <option value="">Seleccionar responsable</option>
                    {activeProfiles.map((profile) => <option key={profile.id} value={profile.id}>{getUserDisplayName(profile)}</option>)}
                  </select>
                  <Icons.ChevronDown aria-hidden="true" />
                </div>
              </label>
              <label className="aam-field">
                <span>Resolución estimada</span>
                <input type="datetime-local" value={expectedResolutionAt} onChange={(event) => setExpectedResolutionAt(event.target.value)} disabled={submitting} />
              </label>
            </div>
          )}

          {actionKey === "set_priority" && (
            <label className="aam-field aam-body-section">
              <span>Nueva prioridad</span>
              <div className="aam-select-wrap">
                <select value={orderType} onChange={(event) => setOrderType(event.target.value)} disabled={submitting}>
                  <option value="orden normal">Normal</option>
                  <option value="orden 911">911</option>
                </select>
                <Icons.ChevronDown aria-hidden="true" />
              </div>
            </label>
          )}

          {actionKey === "register_payment" && (
            <div className="aam-reason-grid aam-body-section">
              <label className="aam-field">
                <span>Estado del pago</span>
                <div className="aam-select-wrap">
                  <select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)} disabled={submitting}>
                    <option value="">Seleccionar estado</option>
                    {paymentStatuses.map((status) => <option key={status} value={status}>{getPaymentStatusLabel(status)}</option>)}
                  </select>
                  <Icons.ChevronDown aria-hidden="true" />
                </div>
              </label>
              {needsInvoice && (
                <label className="aam-field">
                  <span>Código de facturación</span>
                  <input value={invoiceNumber} maxLength={60} onChange={(event) => setInvoiceNumber(event.target.value)} disabled={submitting} />
                </label>
              )}
            </div>
          )}

          {selectorConfig && (
            <label className="aam-field">
              <span>{selectorConfig.label}</span>
              <div className="aam-select-wrap">
                <select
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  disabled={submitting}
                >
                  <option value="">{selectorConfig.optional ? "Sin asignar — Administración" : "Seleccionar responsable"}</option>
                  {targetUsers.map((item) => <option key={item.id} value={item.id}>{getUserDisplayName(item)}</option>)}
                </select>
                <Icons.ChevronDown aria-hidden="true" />
              </div>
              {selectorConfig.hint && <small>{selectorConfig.hint}</small>}
            </label>
          )}

          {MOVE_HINTS[actionKey] && <p className="aam-hint">{MOVE_HINTS[actionKey]}</p>}

          {showReason && (
            <div className="aam-reason-grid aam-body-section">
              <label className="aam-field">
                <span>Motivo</span>
                <div className="aam-select-wrap">
                  <select
                    value={reasonCategory}
                    onChange={(e) => setReasonCategory(e.target.value)}
                    disabled={submitting}
                  >
                    {reasonOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <Icons.ChevronDown aria-hidden="true" />
                </div>
              </label>
              <label className="aam-field">
                <span>Detalle</span>
                <textarea
                  value={reasonDetail}
                  onChange={(e) => setReasonDetail(e.target.value.slice(0, 500))}
                  placeholder={`Explica brevemente por qué se realiza este cambio (mínimo ${reasonMinLength} caracteres).`}
                  rows={4}
                  disabled={submitting}
                />
                <small className="aam-counter">{reasonDetail.length}/500</small>
              </label>
            </div>
          )}

          {error && <div className="aam-error"><Icons.AlertCircle />{error}</div>}
        </div>

        <footer className="aam-footer">
          <button type="button" className="aam-button" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button type="button" className="aam-button primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? "Guardando…" : "Confirmar cambio"}
          </button>
        </footer>
      </section>
    </div>
  );
}
