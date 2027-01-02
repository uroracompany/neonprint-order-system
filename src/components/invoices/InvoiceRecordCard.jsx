// The code of the other system and the payment of one invoice, for whoever confirms it (ADR 0023): the code can be saved first, and
// the payment later. Only what the page needs to ask shows.
// - draft: getPaymentDraft. check: checkPaymentDraft. onChange(patch). onRegister(): saves only the code; nothing when it is already
//   confirmed. onUploadReceipt, onUploading: as in ReceiptField.
import { getCollectModes, isChangedAfterCode } from "../../utils/invoiceRules";
import { METHOD_OPTIONS, PLAN_OPTIONS, isPaymentClaimed } from "../../utils/invoiceView";
import ChoiceField from "../workbench/ChoiceField";
import TextField from "../workbench/TextField";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import BillingCodeField from "./BillingCodeField";
import ReceiptField from "./ReceiptField";

export default function InvoiceRecordCard({ invoice, draft, check, busy, onChange, onRegister, onUploadReceipt, onUploading }) {
  const code = draft.code.trim();
  const canRegister = Boolean(code) && (code !== invoice.billing_code || isChangedAfterCode(invoice));
  const register = (event) => {
    event.preventDefault();
    if (!busy && canRegister) onRegister();
  };
  return (
    <OrderPageCard title={check.needsCode ? "Registro y pago" : "Cobro"} className="op-wide">
      {check.needsCode && (
        <form className="iv-code" onSubmit={register}>
          <BillingCodeField invoice={invoice} placeholder="El que te da el otro sistema" value={draft.code} disabled={busy} onChange={(value) => onChange({ code: value })} />
          <button type="submit" className="op-button is-soft" disabled={busy || !canRegister}>Guardar solo el código</button>
        </form>
      )}
      <div className="iv-two">
        <ChoiceField label={isPaymentClaimed(invoice) ? "¿Cuánto llegó?" : "¿Cuánto paga?"} value={draft.mode} options={PLAN_OPTIONS.filter((option) => getCollectModes(invoice).includes(option.value))} disabled={busy} onChange={(mode) => onChange({ mode })} />
        {["partial", "credit"].includes(draft.mode) && (
          <TextField label={draft.mode === "credit" ? "Paga algo ahora (opcional)" : "Monto recibido"} inputMode="decimal" placeholder="0" value={draft.amount} invalid={check.badAmount && Boolean(draft.amount)} disabled={busy} onChange={(amount) => onChange({ amount })} />
        )}
        {check.needsMethod && <ChoiceField label="Forma de pago" value={draft.method} options={METHOD_OPTIONS} disabled={busy} onChange={(method) => onChange({ method })} />}
        {check.needsMethod && <TextField label="Referencia (opcional)" placeholder="Número de recibo o de transferencia" maxLength={120} value={draft.reference} disabled={busy} onChange={(reference) => onChange({ reference })} />}
        {check.needsReceipt && <ReceiptField reference={draft.receipt?.storedUrl} disabled={busy} onUpload={onUploadReceipt} onChange={(receipt) => onChange({ receipt })} onBusyChange={onUploading} />}
      </div>
    </OrderPageCard>
  );
}
