import { useEffect, useId, useState } from "react";
import { Icons } from "../../utils/icons";

// Owner decision D1 (2026-12-17): the semi_admin who is the order's Caja responsible registers payment
// (Pagado or Parcial) like Caja. Credit stays with Caja and admin; the server and SQL enforce the same rules.
export default function SemiAdminCashierPayment({ order, busy = false, onSubmit }) {
  const invoiceId = useId();
  const statusId = useId();
  const storedInvoice = String(order?.invoice_number || "").trim();
  const isPending = order?.payment_status === "Pending_Payment";
  const canEditInvoice = isPending && order?.invoice_assignment_mode === "cashier";
  const [invoiceNumber, setInvoiceNumber] = useState(storedInvoice);
  const [paymentStatus, setPaymentStatus] = useState(isPending ? "" : "pagado");

  useEffect(() => {
    setInvoiceNumber(storedInvoice);
    setPaymentStatus(isPending ? "" : "pagado");
  }, [order?.id, order?.updated_at, storedInvoice, isPending]);

  const trimmedInvoice = invoiceNumber.trim();
  const canSubmit = Boolean(trimmedInvoice && paymentStatus && !busy && onSubmit);

  return <section className="sa-op-card sa-op-cashier" aria-labelledby="sa-op-cashier-title">
    <div className="sa-op-card-heading"><span className="sa-op-card-kicker">Caja</span><h4 id="sa-op-cashier-title">Registrar pago</h4></div>
    <p className="sa-op-notice sa-op-notice--info">Eres el responsable de Caja de esta orden. El crédito solo lo aprueba Caja o Administración.</p>
    <div className="sa-op-cashier-fields">
      <div className="sa-op-field">
        <label htmlFor={invoiceId}>Código de facturación</label>
        <input
          id={invoiceId}
          value={invoiceNumber}
          onChange={(event) => setInvoiceNumber(event.target.value)}
          readOnly={!canEditInvoice}
          disabled={busy}
          placeholder={canEditInvoice ? "Escribe el código de la factura" : ""}
        />
        {!canEditInvoice && <small>El código ya está registrado en la orden.</small>}
      </div>
      <div className="sa-op-field">
        <label htmlFor={statusId}>Estado del pago</label>
        <select id={statusId} value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)} disabled={busy}>
          {isPending && <option value="">Selecciona…</option>}
          <option value="pagado">Pagado</option>
          {isPending && <option value="parcial">Parcial</option>}
        </select>
        {paymentStatus === "pagado" && <small>Se registra como pago recibido en Caja.</small>}
      </div>
    </div>
    <div className="sa-op-action-line">
      <button
        className="sa-op-button sa-op-button--primary sa-op-button--advanced"
        type="button"
        disabled={!canSubmit}
        onClick={() => canSubmit && onSubmit({ payment_status: paymentStatus, invoice_number: trimmedInvoice })}
      >
        Guardar pago <Icons.ArrowRight aria-hidden="true" />
      </button>
    </div>
  </section>;
}

export function SemiAdminCompletePayment({ busy = false, onSubmit }) {
  const confirmId = useId();
  const [confirmed, setConfirmed] = useState(false);
  return <section className="sa-op-card sa-op-cashier" aria-labelledby="sa-op-cashier-complete-title">
    <div className="sa-op-card-heading"><span className="sa-op-card-kicker">Caja</span><h4 id="sa-op-cashier-complete-title">Pago parcial pendiente</h4></div>
    <p className="sa-op-notice sa-op-notice--info">La orden sigue en Producción con pago parcial. Márcala como pagada cuando el cliente complete el pago.</p>
    <label className="sa-op-cashier-confirm" htmlFor={confirmId}>
      <input id={confirmId} type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={busy} />
      <span>Confirmo que el cliente completó el pago.</span>
    </label>
    <div className="sa-op-action-line">
      <button className="sa-op-button sa-op-button--primary sa-op-button--advanced" type="button" disabled={busy || !confirmed || !onSubmit} onClick={() => onSubmit?.()}>
        Marcar como pagado <Icons.ArrowRight aria-hidden="true" />
      </button>
    </div>
  </section>;
}
