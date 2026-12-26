// The invoice of an order while it is written: what is charged, how the client is going to pay and, beside them, the total and
// the button that sends it to Caja. What is written waits if the person leaves the page. Mount it with the order's id as key,
// inside BoardPage.
// - invoice: the saved one, with its items; null for a new one.
// - onSave(input, send) and onUploadReceipt(file, onProgress) answer { problem }, and the second one its { receipt } too.
import { useCallback, useState } from "react";
import { useBeforeUnload } from "react-router-dom";
import { useKeptState } from "../../hooks/useKeptState";
import { useProfileName } from "../../hooks/useProfileName";
import { INVOICE_STATUS, checkInvoiceDraft, getInvoiceDraft, toInvoiceInput } from "../../utils/invoiceRules";
import { LOCATION_OPTIONS, PLAN_OPTIONS, getInvoiceName, getInvoiceTags } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import { getOrderCode } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import WorkPage from "../workbench/orderpage/WorkPage";
import ChoiceField from "./ChoiceField";
import InvoiceLines from "./InvoiceLines";
import ReceiptField from "./ReceiptField";
import TextField from "./TextField";
import "./invoices.css";

const SAVE_ACTION = { key: "save", label: "Guardar borrador", plain: true };
const getTags = (order, invoice) => (invoice
  ? getInvoiceTags(invoice, order.id)
  : [{ label: `Orden ${getOrderCode(order)}` }, { label: "Borrador", tone: "draft" }]);

export default function InvoiceEditorPage({ order, invoice = null, busy = false, onSave, onUploadReceipt, onDiscard, onBack }) {
  const [initial] = useState(() => getInvoiceDraft(invoice, order));
  // Null while nothing was written: then it is always the saved one.
  const [written, setWritten] = useKeptState(`${order.id}/invoice`, null);
  const [problem, setProblem] = useState("");
  const [uploading, setUploading] = useState(false);
  const seller = useProfileName(order.seller_id);
  const draft = written || initial;
  const receipt = draft.receipt === undefined ? invoice?.receipt_reference || null : draft.receipt;
  const isReturned = invoice?.status === INVOICE_STATUS.RETURNED;

  const change = (patch) => {
    setProblem("");
    setWritten((current) => ({ ...(current || initial), ...patch }));
  };
  const hasUnsaved = Boolean(written) || uploading;
  useBeforeUnload(useCallback((event) => { if (hasUnsaved) event.preventDefault(); }, [hasUnsaved]));

  const check = checkInvoiceDraft(draft, { hasClient: Boolean(order.client_id) });
  const save = async (send) => {
    if (busy || uploading) return;
    if (!send && check.badNumber) {
      setProblem(`${check.problem}.`);
      return;
    }
    const answer = await onSave(toInvoiceInput(draft), send);
    if (answer.problem) setProblem(answer.problem);
    else setWritten(null);
  };
  const upload = async (file, onProgress) => {
    const { problem: failed = "", receipt: saved } = await onUploadReceipt(file, onProgress);
    if (saved) change({ receiptId: saved.fileId, receipt: saved.storedUrl });
    return failed;
  };
  const discard = () => {
    if (invoice) onDiscard();
    else {
      setWritten(null);
      onBack();
    }
  };

  const reason = uploading ? "Espera a que suba el comprobante" : check.problem;
  const paysNow = draft.plan !== "full";
  return (
    <WorkPage
      title={getInvoiceName(invoice)}
      tags={getTags(order, invoice)}
      documentTitle={`${getInvoiceName(invoice)} · ${order.client_name}`}
      subject={invoice}
      actions={[{ ...SAVE_ACTION, label: isReturned ? "Guardar cambios" : SAVE_ACTION.label, disabled: busy || uploading || (!written && Boolean(invoice)) }]}
      menu={invoice || written ? [{ key: "discard", label: isReturned ? "Anular factura" : "Descartar borrador", icon: "cancel", danger: true }] : []}
      menuName="la factura"
      onAction={(action) => (action.key === "save" ? void save(false) : discard())}
      backLabel="Regresar a la orden"
      onBack={onBack}
    >
      {isReturned && <BoardNote role="status"><b>Caja la devolvió.</b> {invoice.return_reason}</BoardNote>}
      {problem && <BoardNote>{problem}</BoardNote>}
      <div className="op-grid">
        <div className="op-work">
          <OrderPageCard title="Productos y servicios" className="op-wide">
            <InvoiceLines lines={draft.lines} disabled={busy} onChange={(lines) => change({ lines })} />
          </OrderPageCard>
          <OrderPageCard title="Cómo va a pagar" className="op-wide">
            <div className="iv-two">
              <ChoiceField label="¿Cuánto paga ahora?" value={draft.plan} options={PLAN_OPTIONS} disabled={busy} onChange={(plan) => change({ plan })} />
              <ChoiceField label="¿Dónde está el cliente?" value={draft.location} options={LOCATION_OPTIONS} disabled={busy} onChange={(location) => change({ location })} />
              {paysNow && (
                <TextField label={draft.plan === "credit" ? "Paga algo ahora (opcional)" : "Monto que paga ahora"} inputMode="decimal" placeholder="0" value={draft.amount} invalid={check.field === "amount" && Boolean(draft.amount)} disabled={busy} onChange={(amount) => change({ amount })} />
              )}
              <TextField label="Descuento (opcional)" inputMode="decimal" placeholder="0" value={draft.discount} invalid={check.field === "discount"} disabled={busy} onChange={(discount) => change({ discount })} />
              <div className={paysNow ? "iv-wide" : undefined}>
                <TextField label="Nota para Caja (opcional)" placeholder="Ej. Paga el resto cuando recoja" maxLength={1000} value={draft.note} disabled={busy} onChange={(note) => change({ note })} />
              </div>
              {draft.location === "whatsapp" && (
                <ReceiptField reference={receipt} disabled={busy} onUpload={upload} onRemove={() => change({ receiptId: null, receipt: null })} onBusyChange={setUploading} />
              )}
            </div>
          </OrderPageCard>
        </div>
        <aside className="op-side">
          <OrderSummary
            summary={{ eyebrow: "Total de la factura", title: formatMoney(check.total), detail: reason && `${reason}.` }}
            facts={[
              { label: "Caja le cobra ahora", value: formatMoney(check.now) },
              { label: draft.plan === "credit" ? "Queda a crédito" : "Queda pendiente", value: formatMoney(check.left) },
            ]}
            primary={{ key: "send", label: "Enviar a Caja", disabled: Boolean(reason), reason }}
            onPrimary={() => void save(true)}
            busy={busy}
          />
          <OrderClientCard order={order} hasReferences={false} facts={[["Nombre", order.client_name], ["Vendió", seller]]} />
        </aside>
      </div>
    </WorkPage>
  );
}
