// What Caja writes to collect an order: the invoice code and the state of the payment. The same in its window and in the
// page of the order. `form` comes from usePaymentForm; `onChooseClient` opens the list of clients when credit needs one.
import { useId } from "react";
import { PAYMENT_STATUS } from "../../utils/constants";
import { getPaymentLabel } from "../../utils/orderPresentation";
import BoardNote from "../workbench/BoardNote";
import "./PaymentFields.css";

// From less to more collected, whatever the order can choose now.
const ORDER = [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.PARTIAL, PAYMENT_STATUS.CREDIT, PAYMENT_STATUS.PAID];

export default function PaymentFields({ form, inputRef, onChooseClient }) {
  const invoiceId = useId();
  const statusId = useId();
  // The state the payment has now is always there, except the one that only says that nothing was collected.
  const isShown = (status) => form.choices.includes(status) || (status === form.chosen && status !== PAYMENT_STATUS.PENDING);
  return (
    <>
      {form.problem && <BoardNote>{form.problem}</BoardNote>}
      <div className="bw-field">
        {form.writesInvoice ? (
          <>
            <label className="bw-label" htmlFor={invoiceId}>Código de factura</label>
            <input
              ref={inputRef}
              id={invoiceId}
              className="bw-input"
              placeholder="Ej. F-1048"
              autoComplete="off"
              value={form.invoiceText}
              disabled={form.saving}
              onChange={(event) => form.setInvoice(event.target.value)}
            />
          </>
        ) : (
          <>
            <span className="bw-label">Código de factura</span>
            <span className="pf-value">{form.invoice || "Sin registrar"}</span>
          </>
        )}
      </div>
      <div className="bw-field">
        <span className="bw-label" id={statusId}>Estado del pago</span>
        <div className="bw-segments pf-states" role="group" aria-labelledby={statusId}>
          {ORDER.filter(isShown).map((status) => (
            <button key={status} type="button" aria-pressed={form.chosen === status} disabled={form.saving} onClick={() => form.setStatus(status)}>
              {getPaymentLabel(status)}
            </button>
          ))}
        </div>
      </div>
      {form.hint && (
        <BoardNote tone="sales" role="status" action={form.needsClient && onChooseClient ? { label: "Elegir cliente", onClick: onChooseClient } : null}>
          {form.hint}
        </BoardNote>
      )}
    </>
  );
}
