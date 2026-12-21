import { Icons } from "../../utils/icons";
import { Modal } from "../orders/CreateOrderModal";
import "./SettleCreditModal.css";

export default function SettleCreditModal({
  open,
  onClose,
  onConfirm,
  clientName,
  invoiceCount,
  invoices = [],
  loading,
  notes,
  onNotesChange,
  error,
}) {
  if (!open) return null;

  return (
    <Modal open={open} onClose={() => { if (!loading) onClose?.(); }} title="Marcar facturas como pagadas" hideStripe closeOnEscape={!loading} closeOnBackdrop={!loading}
      className="pq-credit-settlement-modal" footer={(
        <div className="pq-dialog-actions">
          <button type="button" className="pq-btn pq-btn-secondary" onClick={onClose} disabled={loading}>Cancelar</button>
          <button type="button" className="pq-btn pq-btn-primary" onClick={onConfirm} disabled={loading || !invoiceCount}>{loading ? "Confirmando..." : `Marcar ${invoiceCount || 0} como pagada${invoiceCount === 1 ? "" : "s"}`}</button>
        </div>
      )}>
        <div className="pq-credit-settlement-content">
          <p>
            Las facturas seleccionadas de <strong>{clientName || "este cliente"}</strong> se marcarán como Pagado.
          </p>
          {invoiceCount > 0 && (
            <p className="settle-modal-count">
              <Icons.Receipt /> {invoiceCount} pendiente{invoiceCount === 1 ? "" : "s"} a cerrar
            </p>
          )}
          {invoices.length > 0 && (
            <div className="settle-modal-invoices">
              {invoices.map((inv, index) => (
                <span key={`${inv}-${index}`} className="settle-modal-invoice-badge">
                  {inv}
                </span>
              ))}
            </div>
          )}
          <label className="settle-modal-field">
            <span>Nota de cierre <small>(opcional)</small></span>
            <textarea
              value={notes || ""}
              onChange={(e) => onNotesChange?.(e.target.value)}
              rows={3}
              disabled={loading}
              placeholder="Ej. Confirmación de pago del cliente"
            />
          </label>
          <p className="settle-modal-warning"><Icons.AlertCircle aria-hidden="true" />Esta acción no se puede deshacer. Confirma que el cliente ya pagó.</p>
          {error && <p className="pq-credit-settlement-error" role="alert">{error}</p>}
        </div>
    </Modal>
  );
}
