import { useEffect, useId, useState } from "react";
import { Modal } from "./CreateOrderModal";
import { STAGE_TAKEOVER_MIN_REASON_LENGTH } from "../../utils/semiAdminStageTakeover";
import "./StageTakeoverReasonModal.css";

const STAGE_LABELS = { design: "Diseño", quote: "Caja", delivery: "Entrega" };

export default function StageTakeoverReasonModal({ open, stage, order, onClose, onConfirm, loading = false }) {
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const hintId = useId();
  const trimmedReason = reason.trim();
  const canConfirm = trimmedReason.length >= STAGE_TAKEOVER_MIN_REASON_LENGTH && !loading;
  const stageLabel = STAGE_LABELS[stage] || "la etapa";

  useEffect(() => {
    if (open) setReason("");
  }, [open, order?.id, stage]);

  const handleClose = () => {
    if (!loading) onClose?.();
  };

  return (
    <Modal open={open} onClose={handleClose} title={`Cambiar responsable de ${stageLabel}`} hideStripe closeOnEscape={!loading}>
      <div className="sa-takeover">
        <p className="sa-takeover-text">
          Esta etapa ya tiene un responsable. Indica el motivo del cambio: quedará en el historial y la persona
          recibirá un aviso.
        </p>
        {order?.id && (
          <p className="sa-takeover-order">
            Orden #{order.id.slice(0, 8).toUpperCase()}{order.client_name ? ` · ${order.client_name}` : ""}
          </p>
        )}
        <label className="sa-takeover-label" htmlFor={reasonId}>Motivo del cambio</label>
        <textarea
          id={reasonId}
          className="ps-form-input textarea sa-takeover-input"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Ejemplo: el cliente necesita los cambios hoy y el responsable no está disponible."
          rows={4}
          disabled={loading}
          aria-describedby={hintId}
        />
        <p id={hintId} className="sa-takeover-hint">
          Mínimo {STAGE_TAKEOVER_MIN_REASON_LENGTH} caracteres ({trimmedReason.length}/{STAGE_TAKEOVER_MIN_REASON_LENGTH}).
        </p>
        <div className="sa-takeover-actions">
          <button className="ps-btn-cancel" type="button" onClick={handleClose} disabled={loading}>
            Cancelar
          </button>
          <button className="ps-btn-submit" type="button" onClick={() => canConfirm && onConfirm?.(trimmedReason)} disabled={!canConfirm}>
            {loading ? "Guardando..." : "Cambiar responsable"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
