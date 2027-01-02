// What Control de caja can know of a credit whose order is in the name of somebody else.
import { getPaymentLabel, getPaymentTone } from "../../utils/orderPresentation";
import BoardWindow from "../workbench/BoardWindow";
import { PaymentPill } from "../workbench/orderboard/OrderStatusParts";

export default function CreditInvoiceWindow({ invoice, client, onClose }) {
  const { item, closing } = invoice;
  const rows = [
    ["Orden", <span key="order" className="ob-code">{invoice.orderCode}</span>],
    ["Emitida", invoice.date && `${invoice.date}, ${invoice.age.toLowerCase()}`],
    ["Etapa", invoice.stage],
    ["Pago", item.order?.payment_status && <PaymentPill key="payment" tone={getPaymentTone(item.order.payment_status)}>{getPaymentLabel(item.order.payment_status)}</PaymentPill>],
    [item.status === "void" ? "Anulada" : "Saldada", closing && [closing.text.replace(/^\S+ /, ""), closing.note].filter(Boolean).join(". ")],
  ].filter(([, value]) => value);
  return (
    <BoardWindow
      title={`Factura ${invoice.invoice}`}
      subtitle={client.name || "Cliente sin nombre"}
      stage="quote"
      onClose={onClose}
      footer={<div className="bw-buttons bw-buttons--end"><button type="button" className="bw-button bw-button--soft" onClick={onClose}>Volver</button></div>}
    >
      <div className="bw-form">
        <dl className="bw-rows">
          {rows.map(([label, value]) => <div key={label} className="bw-row"><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {invoice.problem && <p className="bw-hint">{invoice.problem}</p>}
        <p className="bw-muted">La orden está a nombre de otra persona de Control de caja.</p>
      </div>
    </BoardWindow>
  );
}
