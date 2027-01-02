// Caja collects an express invoice (ADR 0013) without leaving its list: the billing code, unless Control wrote it, how it is paid and one button. It is
// always paid whole; for a part of it, or on credit, the page of the invoice opens.
// - onCollect(payment) answers { problem }, and the page closes the window. onReturn: back to Diseño. onOpen: the whole page.
import { useId, useRef, useState } from "react";
import { describeExpress } from "../../utils/expressRules";
import { checkPaymentDraft, getPaymentDraft } from "../../utils/invoiceRules";
import { METHOD_OPTIONS, getReturnAction, isPaymentClaimed } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import BillingCodeField from "../invoices/BillingCodeField";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ChoiceField from "../workbench/ChoiceField";
import ExpressTag from "./ExpressTag";
import "../invoices/invoices.css";
import "../workbench/orderpage/OrderPage.css";
import "./express.css";

export default function CollectExpressWindow({ invoice, busy = false, onClose, onCollect, onReturn, onOpen }) {
  const formId = useId();
  const codeRef = useRef(null);
  const [draft, setDraft] = useState(() => ({ ...getPaymentDraft(invoice), mode: "full" }));
  const [error, setError] = useState("");
  const check = checkPaymentDraft(invoice, draft);
  const problem = invoice.order.operational_status === "blocked" ? "La orden está bloqueada" : check.problem;
  const change = (patch) => {
    setError("");
    setDraft((current) => ({ ...current, ...patch }));
  };
  const collect = async (event) => {
    event.preventDefault();
    if (busy || problem) return;
    const answer = await onCollect({ mode: "full", amount: check.receives, method: draft.method, code: draft.code.trim() });
    if (answer.problem) setError(answer.problem);
  };

  return (
    <BoardWindow
      title={invoice.client_name}
      eyebrow={<><span className="ob-code">{invoice.code}</span> <ExpressTag /></>}
      stage="quote"
      busy={busy}
      closeOnBackdrop={!draft.code.trim()}
      initialFocusRef={check.needsCode ? codeRef : undefined}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onReturn}>{getReturnAction(invoice).label}</button>
          <button type="submit" form={formId} className="bw-button" disabled={busy || Boolean(problem)} title={problem || undefined}>
            {busy ? "Guardando…" : `${isPaymentClaimed(invoice) ? "Confirmar" : "Cobrar"} ${formatMoney(invoice.total)}`}
          </button>
        </div>
      )}
    >
      {error && <BoardNote>{error}</BoardNote>}
      <form id={formId} className="bw-form" onSubmit={collect}>
        <div className="ex-bill">
          <ul>
            {invoice.items.map((item) => <li key={item.position}><span>{item.description}<small>{item.quantity} x {formatMoney(item.unit_price)}</small></span><b>{formatMoney(item.amount)}</b></li>)}
          </ul>
          {invoice.billing_code && <p><span>Código de facturación</span><b>{invoice.billing_code}</b></p>}
          <p><span>{describeExpress(invoice.order.express)}</span><strong>{formatMoney(invoice.total)}</strong></p>
        </div>
        {invoice.receipt_reference && <OrderVoucherPreview order={{ preview_image: invoice.receipt_reference }} title="Comprobante de pago" className="op-voucher iv-receipt ex-receipt" bare />}
        {check.needsCode && <BillingCodeField ref={codeRef} invoice={invoice} placeholder="El de la factura que le das al cliente" value={draft.code} disabled={busy} onChange={(code) => change({ code })} />}
        <ChoiceField label="Forma de pago" value={draft.method} options={METHOD_OPTIONS} disabled={busy} onChange={(method) => change({ method })} />
        <p className="ex-more">¿Paga una parte o a crédito? <button type="button" className="bw-link" disabled={busy} onClick={onOpen}>Abrir la factura completa</button></p>
      </form>
    </BoardWindow>
  );
}
