// The payment in the page of an order without an invoice: its state or, when it went to Producción with a part paid, how the rest
// is settled. onSave(status). onChooseClient(): credit needs a registered client.
import { useState } from "react";
import { PAYMENT_STATUS } from "../../utils/constants";
import { getPaymentLabel, getPaymentTone } from "../../utils/orderPresentation";
import { canCompletePayment, needsClientForCredit } from "../../utils/quoteOrderRules";
import BoardNote from "../workbench/BoardNote";
import ChoiceField from "../workbench/ChoiceField";
import { PaymentPill } from "../workbench/orderboard/OrderStatusParts";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import "./PaymentCard.css";

const OPTIONS = [PAYMENT_STATUS.PAID, PAYMENT_STATUS.CREDIT].map((value) => ({ value, label: getPaymentLabel(value) }));

export default function PaymentCard({ order, busy, onSave, onChooseClient }) {
  const [status, setStatus] = useState("");
  const canPay = canCompletePayment(order);
  const needsClient = canPay && needsClientForCredit(order, status);
  const submit = (event) => {
    event.preventDefault();
    if (!busy && status && !needsClient) onSave(status);
  };
  return (
    <OrderPageCard title="Cobro" className="op-pay">
      <form className="pf-form" onSubmit={submit}>
        <div className="bw-field">
          <span className="bw-label">Código de facturación</span>
          <span className="pf-value">{order.invoice_number || "Sin registrar"}</span>
        </div>
        <div className="bw-field">
          <span className="bw-label">Estado del pago</span>
          <span><PaymentPill tone={getPaymentTone(order.payment_status)}>{getPaymentLabel(order.payment_status)}</PaymentPill></span>
        </div>
        {canPay && <ChoiceField label="¿Cómo queda el resto?" value={status} options={OPTIONS} disabled={busy} onChange={setStatus} />}
        {needsClient && (
          <BoardNote tone="sales" role="status" action={{ label: "Elegir cliente", onClick: onChooseClient }}>Para darle crédito, la orden necesita un cliente registrado.</BoardNote>
        )}
        {canPay && (
          <div className="op-foot-row">
            <button type="submit" className="op-button is-main" disabled={busy || !status || needsClient}>Guardar pago</button>
          </div>
        )}
      </form>
    </OrderPageCard>
  );
}
