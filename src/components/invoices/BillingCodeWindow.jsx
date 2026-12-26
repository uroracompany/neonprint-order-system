// Corrects the billing code of an invoice that Caja already collected, or adds the one it does not have.
// Mount it to open it. onSaved(): the invoice changed, read it again. onMessage(text).
import { useId, useState } from "react";
import { changeBillingCode, getInvoiceError, isInvoiceStale } from "../../services/invoicesService";
import { MAX_BILLING_CODE } from "../../utils/invoiceRules";
import { getCodeAction, getInvoiceName } from "../../utils/invoiceView";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import TextField from "../workbench/TextField";

export default function BillingCodeWindow({ invoice, onSaved, onMessage, onClose }) {
  const [code, setCode] = useState(invoice.billing_code || "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const formId = useId();
  const written = code.trim();
  const canSave = !busy && Boolean(written) && written !== invoice.billing_code;

  const save = async (event) => {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    const { error } = await changeBillingCode(invoice, written);
    // Also after an error: if someone changed it first, the person sees the new version.
    await onSaved();
    setBusy(false);
    if (error && !isInvoiceStale(error)) {
      setProblem(getInvoiceError(error, "No se pudo guardar el código.", "invoice-code"));
      return;
    }
    onClose();
    if (error) onMessage(getInvoiceError(error, "", "invoice-code"), "error");
    else onMessage("Código de facturación guardado");
  };

  return (
    <BoardWindow
      title={getCodeAction(invoice).label}
      subtitle={`${getInvoiceName(invoice)}, ${invoice.client_name}`}
      stage="quote"
      onTop
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="submit" form={formId} className="bw-button" disabled={!canSave}>{busy ? "Guardando…" : "Guardar código"}</button>
        </div>
      )}
    >
      <form id={formId} className="bw-form" onSubmit={save}>
        {problem && <BoardNote>{problem}</BoardNote>}
        <TextField label="Código de facturación" maxLength={MAX_BILLING_CODE} value={code} disabled={busy} onChange={setCode} />
        <p className="bw-hint">Cambia también en la orden y en Créditos. Queda en el historial quién lo cambió.</p>
      </form>
    </BoardWindow>
  );
}
