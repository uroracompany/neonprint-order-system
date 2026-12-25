// The payment in the page of an order: what Caja writes, or what it says when there is nothing to change.
// `form` comes from usePaymentForm.
import { getPaymentLabel, getPaymentTone } from "../../utils/orderPresentation";
import { formatMoment } from "../../utils/orderStage";
import { PaymentPill } from "../workbench/orderboard/OrderStatusParts";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import PaymentFields from "./PaymentFields";

export default function PaymentCard({ order, form, partRef, onChooseClient }) {
  const submit = (event) => {
    event.preventDefault();
    void form.save();
  };
  return (
    <OrderPageCard ref={partRef} title="Cobro" className="op-pay pf-card">
      {form.mode ? (
        <form className="pf-form" onSubmit={submit}>
          <PaymentFields form={form} onChooseClient={onChooseClient} />
          <div className="op-foot-row">
            {form.savedAt && <p role="status">Guardado {formatMoment(form.savedAt)}</p>}
            <button type="submit" className="op-button is-main" disabled={form.saving || !form.canSave}>
              {form.saving ? "Guardando…" : form.isInvoiceOnly ? "Guardar código" : "Guardar pago"}
            </button>
          </div>
        </form>
      ) : (
        <div className="pf-facts">
          <div className="bw-field">
            <span className="bw-label">Código de factura</span>
            <span className="pf-value">{order.invoice_number || "Sin registrar"}</span>
          </div>
          <div className="bw-field">
            <span className="bw-label">Estado del pago</span>
            <span><PaymentPill tone={getPaymentTone(order.payment_status)}>{getPaymentLabel(order.payment_status)}</PaymentPill></span>
          </div>
          {form.savedAt && <p className="bw-muted" role="status">Guardado {formatMoment(form.savedAt)}</p>}
        </div>
      )}
    </OrderPageCard>
  );
}
