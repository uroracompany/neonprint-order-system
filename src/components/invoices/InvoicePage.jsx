// One invoice, to read, for every section: what it charges, its payments and the client, and beside them the dark card. Goes
// inside BoardPage. The section brings its actions:
// - actions, menu, onAction, primary: as in OrderPage. summary, facts: what the dark card says, when it is not the usual.
// - children: between the lines and the payments, where Control de caja confirms it. clientFacts: as in OrderClientCard. people: a card under
//   the dark one. hasOfficial: shows the invoice of the other system, for whoever does not attach it.
import { formatPhoneForDisplay } from "../../utils/clients";
import { PRINT_ACTION, formatPayment, getInvoiceName, getInvoiceNote, getInvoiceTags, getMethodLabel } from "../../utils/invoiceView";
import { INVOICE_STATUS } from "../../utils/invoiceRules";
import { formatMoney } from "../../utils/money";
import { formatMoment } from "../../utils/orderStage";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import WorkPage from "../workbench/orderpage/WorkPage";
import InvoiceSheet from "./InvoiceSheet";
import InvoiceTable from "./InvoiceTable";
import "./invoices.css";

const getFacts = (invoice) => [
  { label: "Pagado", value: formatMoney(invoice.paid) },
  { label: "Queda pendiente", value: formatMoney(invoice.balance) },
];

const ReceiptCard = ({ title, reference }) => (
  <OrderPageCard title={title} className="op-wide">
    <OrderVoucherPreview order={{ preview_image: reference }} title={title} className="op-voucher iv-receipt" bare />
  </OrderPageCard>
);

export default function InvoicePage({ invoice, actions = [PRINT_ACTION], menu = [], onAction, onBack, backLabel, summary, facts, primary = null, onPrimary, busy = false, clientFacts = [], people = null, notice, hasOfficial = false, children }) {
  const isVoid = invoice.status === INVOICE_STATUS.VOID;
  const name = getInvoiceName(invoice);
  const run = (action) => {
    if (action.key === "print") window.print();
    else onAction(action, invoice);
  };
  return (
    <WorkPage
      title={name}
      tags={getInvoiceTags(invoice, invoice.order_id)}
      documentTitle={`${name} · ${invoice.client_name}`}
      subject={invoice}
      actions={actions}
      menu={menu}
      menuName={`la ${name.toLowerCase()}`}
      onAction={run}
      backLabel={backLabel}
      onBack={onBack}
    >
      {notice}
      <div className="op-grid">
        <div className="op-work">
          <OrderPageCard title="Qué se cobra" className="op-wide">
            <InvoiceTable invoice={invoice} />
            {invoice.note && <p className="iv-note"><b>{invoice.owner_name ? `Nota de ${invoice.owner_name}:` : "Nota:"}</b> {invoice.note}</p>}
          </OrderPageCard>
          {invoice.receipt_reference && <ReceiptCard title="Comprobante de pago" reference={invoice.receipt_reference} />}
          {children}
          {hasOfficial && invoice.official_reference && <ReceiptCard title="Factura oficial" reference={invoice.official_reference} />}
          {invoice.payments.length > 0 && (
            <OrderPageCard title={invoice.payments.some((payment) => Number(payment.amount) < 0) ? "Pagos y devoluciones" : "Pagos recibidos"} className="op-wide">
              <ul className="iv-payments">
                {invoice.payments.map((payment) => (
                  <li key={payment.id}>
                    <b>{formatPayment(payment)}</b>
                    <span>{[getMethodLabel(payment.method), payment.reference].filter(Boolean).join(", ")}</span>
                    <small>{[formatMoment(payment.received_at), payment.received_by_name].filter(Boolean).join(", ")}</small>
                  </li>
                ))}
              </ul>
            </OrderPageCard>
          )}
          {invoice.payments.filter((payment) => payment.receipt_reference).map((payment) => (
            <ReceiptCard key={payment.id} title={`Comprobante del pago de ${formatMoney(payment.amount)}`} reference={payment.receipt_reference} />
          ))}
        </div>
        <aside className="op-side">
          <OrderSummary
            summary={summary || { eyebrow: "Total de la factura", title: formatMoney(invoice.total), detail: isVoid ? `Anulada: ${invoice.void_reason || "sin motivo"}` : getInvoiceNote(invoice) }}
            facts={facts || getFacts(invoice)}
            primary={primary}
            onPrimary={onPrimary}
            busy={busy}
          />
          {people}
          <OrderClientCard
            order={{ client_contact: formatPhoneForDisplay(invoice.client_phone) }}
            hasReferences={false}
            facts={[["Nombre", invoice.client_name], ...clientFacts, ["Código de facturación", invoice.billing_code]]}
          />
        </aside>
      </div>
      <InvoiceSheet invoice={invoice} />
    </WorkPage>
  );
}
