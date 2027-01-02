// The invoice inside the page of its order: its number, its amounts and the button that opens it. `invoice`: the one of the
// list, or null while there is none; `canWrite`: this person can make it or correct it; `canCollect`:
// they confirm its payment.
import { getInvoiceNote } from "../../utils/invoiceView";
import { INVOICE_STATUS } from "../../utils/invoiceRules";
import { formatMoney } from "../../utils/money";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderEmpty from "../workbench/orderpage/OrderEmpty";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import InvoiceTag from "./InvoiceTag";
import "./invoices.css";

export default function OrderInvoiceCard({ invoice, canWrite = false, canCollect = false, partRef, onOpen }) {
  if (!invoice) {
    return (
      <OrderPageCard ref={partRef} title="Factura" className="iv-card">
        <OrderEmpty icon="receipt" title="Sin factura todavía" hint={canWrite ? "Con ella la orden va a Control de caja." : "La hace quien lleva la orden."} />
        {canWrite && <button type="button" className="op-button op-foot is-main" onClick={onOpen}><BoardIcon name="plus" size={16} />Crear factura</button>}
      </OrderPageCard>
    );
  }
  const isDraft = invoice.status === INVOICE_STATUS.DRAFT;
  const rows = [
    ["Número", invoice.code ? <span key="code" className="op-tag">{invoice.code}</span> : "Al enviarla"],
    ...(invoice.billing_code ? [["Código de facturación", <b key="billing">{invoice.billing_code}</b>]] : []),
    ["Total", formatMoney(invoice.total)],
    ["Pagado", formatMoney(invoice.paid)],
    ["Queda", formatMoney(invoice.balance)],
  ];
  let button = { icon: "eye", label: "Ver factura" };
  if (canWrite) button = { icon: "edit", label: isDraft ? "Completar" : "Corregir" };
  else if (canCollect) button = { icon: "receipt", label: invoice.status === INVOICE_STATUS.SENT ? "Confirmar" : "Cobrar" };
  const note = isDraft ? "Todavía no la envías" : getInvoiceNote(invoice);
  return (
    <OrderPageCard ref={partRef} title="Factura" className="iv-card" aside={<InvoiceTag invoice={invoice} />}>
      <dl className="iv-facts">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="op-foot-row">
        <p className="bw-muted">{note}</p>
        <button type="button" className={`op-button op-foot${canWrite || canCollect ? " is-main" : ""}`} onClick={onOpen}>
          <BoardIcon name={button.icon} size={16} />{button.label}
        </button>
      </div>
    </OrderPageCard>
  );
}
