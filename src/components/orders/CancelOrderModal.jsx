// Confirms the cancellation of an order and asks for its reason.
import { useEffect, useId, useState } from "react";
import { isPaymentCredit, isPaymentPaid, isPaymentPartial } from "../../utils/constants";
import { Modal } from "./CreateOrderModal";

export default function CancelOrderModal({ open, onClose, onConfirm, order, loading, minReasonLength = 1 }) {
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
      <div style={{ minWidth: "min(350px, 100%)", paddingTop: 8 }}>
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
