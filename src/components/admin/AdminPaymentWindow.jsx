// "Registrar un pago" of an order without invoice: how it is paid and its billing code. `options`: getPaymentOptions.
// onConfirm({ status, code }).
import { useState } from "react";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import ChoiceField from "../workbench/ChoiceField";
import TextField from "../workbench/TextField";

export default function AdminPaymentWindow({ order, options, busy, onClose, onConfirm }) {
  const [status, setStatus] = useState(options.length === 1 ? options[0].value : "");
  const [code, setCode] = useState(order.invoice_number || "");
  const needsCode = Boolean(status) && status !== "Pending_Payment";
  // With something already collected, the code stays the one of that payment.
  const canWriteCode = needsCode && !(order.invoice_number && order.payment_status !== "Pending_Payment");
  const isReady = Boolean(status) && (!needsCode || Boolean(code.trim()));
  const submit = (event) => {
    event.preventDefault();
    if (isReady && !busy) onConfirm({ status, code: code.trim() });
  };
  return (
    <BoardWindow title="Registrar un pago" stage="quote" busy={busy} onClose={onClose}>
      <form className="bw-form" onSubmit={submit}>
        <OrderSummaryRow order={order} />
        <ChoiceField label="¿Cómo queda?" options={options} value={status} onChange={setStatus} disabled={busy} />
        {canWriteCode && <TextField label="Código de facturación" placeholder="El número de tu factura" value={code} disabled={busy} onChange={setCode} />}
        <button type="submit" className="bw-button" disabled={!isReady || busy}>{busy ? "Guardando…" : "Guardar pago"}</button>
      </form>
    </BoardWindow>
  );
}
