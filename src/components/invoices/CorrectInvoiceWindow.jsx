// Administración corrects an invoice that was already confirmed (ADR 0018): its lines and its discount. What the client paid stays;
// the difference is collected in Control de caja or given back here. Before it is confirmed, whoever confirms it corrects its price here
// too, and its designer hears about it. Mount it to open it.
// - invoice: with its items and `order`. onSaved(): the invoice changed, read it again. onMessage(text, tone).
import { useState } from "react";
import { correctInvoice, correctSentInvoice, getInvoiceError, isInvoiceStale } from "../../services/invoicesService";
import { INVOICE_STATUS, checkCorrection, getInvoiceDraft } from "../../utils/invoiceRules";
import { METHOD_OPTIONS, getInvoiceName } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ChoiceField from "../workbench/ChoiceField";
import TextField from "../workbench/TextField";
import InvoiceLines from "./InvoiceLines";
import "./invoices.css";

export default function CorrectInvoiceWindow({ invoice, onSaved, onMessage, onClose }) {
  const [draft, setDraft] = useState(() => ({ ...getInvoiceDraft(invoice), reason: "", refundMethod: "" }));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const change = (patch) => {
    setProblem("");
    setDraft((current) => ({ ...current, ...patch }));
  };
  const check = checkCorrection(invoice, draft);
  const isSent = invoice.status === INVOICE_STATUS.SENT;

  const save = async () => {
    setBusy(true);
    const correction = { ...check.input, reason: draft.reason.trim() };
    const { error } = await (isSent ? correctSentInvoice(invoice, correction) : correctInvoice(invoice, { ...correction, refundMethod: check.refund ? draft.refundMethod : null }));
    // If someone changed it first, the person sees the new version; any other error is said at once.
    const reading = onSaved();
    if (!error || isInvoiceStale(error)) await reading;
    setBusy(false);
    const failure = error ? getInvoiceError(error, "No se pudo corregir la factura.", "correct-invoice") : "";
    if (error && !isInvoiceStale(error)) {
      setProblem(failure);
      return;
    }
    onClose();
    onMessage(failure || `Factura ${invoice.code} corregida`, error ? "error" : "success");
  };

  return (
    <BoardWindow
      title="Corregir factura"
      subtitle={`${getInvoiceName(invoice)}, ${invoice.client_name}`}
      stage="quote"
      wide
      onTop
      busy={busy}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={busy || Boolean(check.problem)} title={check.problem || undefined} onClick={save}>{busy ? "Guardando…" : "Guardar corrección"}</button>
        </div>
      )}
    >
      {problem && <BoardNote>{problem}</BoardNote>}
      <InvoiceLines lines={draft.lines} disabled={busy} onChange={(lines) => change({ lines })} />
      <div className="iv-two">
        <TextField label="Descuento (opcional)" inputMode="decimal" placeholder="0" value={draft.discount} disabled={busy} onChange={(discount) => change({ discount })} />
        <TextField label="¿Por qué se corrige?" placeholder="Ej. El banner era de 3 x 5" maxLength={500} value={draft.reason} disabled={busy} onChange={(reason) => change({ reason })} />
        {check.refund > 0 && (
          <div className="iv-wide">
            <ChoiceField label="¿Cómo se le devuelve el dinero?" options={METHOD_OPTIONS} value={draft.refundMethod} disabled={busy} onChange={(refundMethod) => change({ refundMethod })} />
          </div>
        )}
      </div>
      <dl className="iv-facts">
        <div><dt>Total de la factura</dt><dd>{check.total === Number(invoice.total) ? formatMoney(check.total) : `${formatMoney(invoice.total)} → ${formatMoney(check.total)}`}</dd></div>
        {!isSent && <div><dt>Ya pagó</dt><dd>{formatMoney(invoice.paid)}</dd></div>}
        {!isSent && <div><dt>{check.refund > 0 ? "Se le devuelve" : "Queda por cobrar"}</dt><dd>{formatMoney(check.refund || check.left)}</dd></div>}
      </dl>
      {(check.problem || isSent) && <p className="bw-hint" role="status">{check.problem || `${invoice.owner_name || "Quien la envió"} recibe un aviso con el cambio${invoice.billing_code ? ", y hay que guardar otra vez su código" : ""}`}.</p>}
    </BoardWindow>
  );
}
