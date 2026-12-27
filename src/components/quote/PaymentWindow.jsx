// Collects an order without leaving the list. Mount it with the order's id as key; the page saves it and closes it.
import { useId, useRef } from "react";
import { usePaymentForm } from "../../hooks/usePaymentForm";
import { getPaymentTitle } from "../../utils/quoteOrderView";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import PaymentFields from "./PaymentFields";

export default function PaymentWindow({ order, onSave, onClose, onChooseClient }) {
  const form = usePaymentForm({ order, onSave });
  const formId = useId();
  const invoiceRef = useRef(null);
  const submit = (event) => {
    event.preventDefault();
    void form.save();
  };
  return (
    <BoardWindow
      title={getPaymentTitle(order)}
      stage="quote"
      busy={form.saving}
      // What was written is not lost with a click outside.
      closeOnBackdrop={!form.hasDraft}
      initialFocusRef={form.writesInvoice && !form.invoiceText ? invoiceRef : undefined}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={form.saving} onClick={onClose}>Volver</button>
          <button type="submit" form={formId} className="bw-button" disabled={form.saving || !form.canSave}>
            {form.saving ? "Guardando…" : form.isInvoiceOnly ? "Guardar código" : "Guardar pago"}
          </button>
        </div>
      )}
    >
      <form id={formId} className="bw-form" onSubmit={submit}>
        <OrderSummaryRow order={order} />
        <PaymentFields form={form} inputRef={invoiceRef} onChooseClient={onChooseClient} />
      </form>
    </BoardWindow>
  );
}
