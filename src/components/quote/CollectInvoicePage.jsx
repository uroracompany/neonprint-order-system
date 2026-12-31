// One invoice for Caja: what it charges, what the client pays now and, beside them, what is left and the button that registers
// it. The first payment also authorises the order. Mount it with the invoice's id as key, inside BoardPage.
// - collects: false for Control, which only reads it once it was reviewed. canCredit: whoever collects can give credit. people: as in InvoicePage. - onCollect(payment) answers { problem }. onUploadReceipt: as in ReceiptField.
import { useState } from "react";
import { INVOICE_STATUS, checkPaymentDraft, getCollectModes, getPaymentDraft, isInvoiceAuthorized, isInvoiceCollectable } from "../../utils/invoiceRules";
import { METHOD_OPTIONS, PLAN_OPTIONS, getCodeAction, getInvoiceNote, isPaymentClaimed } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import ChoiceField from "../workbench/ChoiceField";
import BillingCodeField from "../invoices/BillingCodeField";
import InvoicePage from "../invoices/InvoicePage";
import ReceiptField from "../invoices/ReceiptField";
import TextField from "../workbench/TextField";
import BoardNote from "../workbench/BoardNote";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

function getPrimary(invoice, draft, check) {
  const isFirst = invoice.status === INVOICE_STATUS.SENT;
  if (!draft) return { key: "start", label: invoice.status === INVOICE_STATUS.PARTIAL ? "Cobrar el resto" : "Registrar otro pago" };
  const register = isPaymentClaimed(invoice) ? "Confirmar pago" : "Registrar pago";
  const label = check.receives || draft.mode !== "credit" ? register : "Dar crédito";
  return { key: "collect", label: isFirst ? `${label} y autorizar` : label, busyLabel: "Guardando…" };
}

export default function CollectInvoicePage({ invoice, menu, busy, onAction, onCollect, onUploadReceipt, onBack, backLabel, collects = true, canCredit = true, people = null }) {
  const canCollect = collects && isInvoiceCollectable(invoice);
  // Null after a payment: the page shows how the invoice was left, and another one starts only when it is asked for.
  const [draft, setDraft] = useState(() => (canCollect ? getPaymentDraft(invoice, { canCredit }) : null));
  const [problem, setProblem] = useState("");
  const [uploading, setUploading] = useState(false);
  const isFirst = invoice.status === INVOICE_STATUS.SENT;
  const isBlocked = invoice.order?.operational_status === "blocked";
  const written = canCollect ? draft : null;
  const check = written && checkPaymentDraft(invoice, written);
  const isClaimed = isPaymentClaimed(invoice);
  const lacksCode = isInvoiceAuthorized(invoice) && !invoice.billing_code;
  const reason = isBlocked ? "La orden está bloqueada" : uploading ? "Espera a que suba el comprobante" : check?.problem || "";

  const change = (patch) => {
    setProblem("");
    setDraft((current) => ({ ...current, ...patch }));
  };
  const collect = async () => {
    setProblem("");
    const answer = await onCollect({
      mode: written.mode,
      amount: check.receives,
      method: check.needsMethod ? written.method : null,
      reference: check.needsMethod ? written.reference.trim() : "",
      code: check.needsCode ? written.code.trim() : "",
      receiptId: check.needsReceipt ? written.receipt.fileId : null,
    });
    if (answer.problem) setProblem(answer.problem);
    else setDraft(null);
  };

  const primary = canCollect ? getPrimary(invoice, written, check) : null;
  const detail = isFirst ? `${isClaimed ? "Comprueba que el dinero llegó. " : ""}Al registrarlo, ${invoice.order?.express ? "la orden pasa sola a Producción si tiene su archivo." : `${invoice.owner_name || "quien la envió"} recibe el aviso y puede enviar la orden a Producción.`}` : getInvoiceNote(invoice);
  return (
    <InvoicePage
      invoice={invoice}
      menu={menu}
      onAction={onAction}
      backLabel={backLabel}
      onBack={onBack}
      summary={written && { eyebrow: "Total de la factura", title: formatMoney(invoice.total), detail: reason ? `${reason}.` : detail, problem }}
      facts={written && [
        ...(isFirst ? [] : [{ label: "Pagado", value: formatMoney(invoice.paid) }]),
        { label: "Recibes ahora", value: formatMoney(check.receives) },
        { label: written.mode === "credit" ? "Queda a crédito" : "Queda pendiente", value: formatMoney(check.left) },
      ]}
      primary={primary && (written && reason ? { ...primary, disabled: true, reason } : primary)}
      onPrimary={(action) => (action.key === "start" ? setDraft(getPaymentDraft(invoice, { canCredit })) : void collect())}
      busy={busy}
      people={people}
      clientFacts={people ? [] : [["Vendió", invoice.order?.seller_name], ["La envió", invoice.owner_name]]}
      notice={lacksCode && <BoardNote action={{ label: getCodeAction(invoice).label, onClick: () => onAction(getCodeAction(invoice), invoice) }}>Esta factura no tiene código de facturación.</BoardNote>}
    >
      {written && (
        <OrderPageCard title="Cobro" className="op-wide">
          <div className="iv-two">
            {check.needsCode && <BillingCodeField invoice={invoice} placeholder="El de la factura que le das al cliente" value={written.code} disabled={busy} onChange={(code) => change({ code })} />}
            <ChoiceField label={isClaimed ? "¿Cuánto llegó?" : "¿Cuánto paga?"} value={written.mode} options={PLAN_OPTIONS.filter((option) => getCollectModes(invoice, { canCredit }).includes(option.value))} disabled={busy} onChange={(mode) => change({ mode })} />
            {["partial", "credit"].includes(written.mode) && (
              <TextField label={written.mode === "credit" ? "Paga algo ahora (opcional)" : "Monto recibido"} inputMode="decimal" placeholder="0" value={written.amount} invalid={check.badAmount && Boolean(written.amount)} disabled={busy} onChange={(amount) => change({ amount })} />
            )}
            {check.needsMethod && <ChoiceField label="Forma de pago" value={written.method} options={METHOD_OPTIONS} disabled={busy} onChange={(method) => change({ method })} />}
            {check.needsMethod && <TextField label="Referencia (opcional)" placeholder="Número de recibo o de transferencia" maxLength={120} value={written.reference} disabled={busy} onChange={(reference) => change({ reference })} />}
            {check.needsReceipt && <ReceiptField reference={written.receipt?.storedUrl} disabled={busy} onUpload={onUploadReceipt} onChange={(receipt) => change({ receipt })} onBusyChange={setUploading} />}
          </div>
        </OrderPageCard>
      )}
    </InvoicePage>
  );
}
