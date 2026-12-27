// The state of an invoice, in its colour.
import { getInvoiceStatus } from "../../utils/invoiceView";

export default function InvoiceTag({ invoice }) {
  const { label, tone } = getInvoiceStatus(invoice);
  return <span className={`op-tag is-${tone}`}>{label}</span>;
}
