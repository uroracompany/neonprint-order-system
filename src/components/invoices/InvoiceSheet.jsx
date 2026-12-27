// The invoice on paper (Carta). It is not on the screen: while it is mounted, printing the page prints only this.
import { createPortal } from "react-dom";
import Logo from "../../assets/images/logo-neonprint.jpg";
import { formatPhoneForDisplay } from "../../utils/clients";
import { getInvoiceStatus, getMethodLabel } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import { formatPaperDate, getOrderCode } from "../../utils/orderStage";
import { STORE_PHONE_DISPLAY } from "../../utils/storeContact";
import InvoiceTable from "./InvoiceTable";

export default function InvoiceSheet({ invoice }) {
  const phone = formatPhoneForDisplay(invoice.client_phone);
  const facts = [
    ["Fecha", formatPaperDate(invoice.sent_at || invoice.created_at)],
    ["Orden", invoice.order_id && getOrderCode({ id: invoice.order_id })],
    ["Código de facturación", invoice.billing_code],
    ["Estado", getInvoiceStatus(invoice).label],
  ].filter(([, value]) => value);
  return createPortal(
    <div className="ob-root iv-sheet" aria-hidden="true">
      <header>
        <img src={Logo} alt="" />
        <div><b>Neon Print</b><span>Santo Domingo, República Dominicana</span><span>{STORE_PHONE_DISPLAY}</span></div>
        <strong>Factura {invoice.code}</strong>
      </header>
      <section>
        <div><small>Cliente</small><b>{invoice.client_name}</b>{phone && <span>{phone}</span>}</div>
        <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>
      <InvoiceTable invoice={invoice} />
      <footer>
        {invoice.payments.map((payment) => (
          <p key={payment.id}><span>{Number(payment.amount) < 0 ? "Devolución" : "Pago"}, {formatPaperDate(payment.received_at)}, {getMethodLabel(payment.method).toLowerCase()}</span><b>{formatMoney(payment.amount)}</b></p>
        ))}
        <p className="iv-sheet__left"><span>Queda por pagar</span><b>{formatMoney(invoice.balance)}</b></p>
        <small>Documento interno, sin valor fiscal.</small>
      </footer>
    </div>,
    document.body
  );
}
