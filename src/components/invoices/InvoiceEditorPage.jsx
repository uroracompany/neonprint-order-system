// The invoice of an order while it is written: what is charged, where the client pays and, beside them, the total and the
// button that sends the order to Control de caja, once it is complete. Only for a client that pays by WhatsApp it also says how much, with
// its photo. Until then it is a quote, which can go to the client by WhatsApp. What is written waits if the person leaves the page. Mount
// it with the order's id as key, inside BoardPage.
// - invoice: the saved one, with its items; null for a new one.
// - onSave(input, send) answers { problem }; onUploadReceipt: as in ReceiptField.
import { useCallback, useMemo, useState } from "react";
import { useBeforeUnload } from "react-router-dom";
import { useKeptState } from "../../hooks/useKeptState";
import { useOrderRequests } from "../../hooks/useOrderRequests";
import { useProfileName } from "../../hooks/useProfileName";
import { buildClientWhatsAppUrl } from "../../utils/clientWhatsApp";
import { describeDesignerGaps, getDesignerGaps } from "../../utils/designerOrderRules";
import { MAX_EXPRESS_PRODUCTS } from "../../utils/expressRules";
import { INVOICE_STATUS, checkInvoiceDraft, getInvoiceDraft, isPaidRemotely, toInvoiceInput } from "../../utils/invoiceRules";
import { CHARGE_OPTIONS, CLAIM_OPTIONS, NO_CHARGE, getInvoiceName, getInvoiceTags, getQuoteMessage } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import { getOrderCode } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import WorkPage from "../workbench/orderpage/WorkPage";
import ChoiceField from "../workbench/ChoiceField";
import InvoiceLines from "./InvoiceLines";
import ReceiptField from "./ReceiptField";
import TextField from "../workbench/TextField";
import "./invoices.css";

const SAVE_ACTION = { key: "save", label: "Guardar borrador", plain: true };
const QUOTE_ACTION = { key: "quote", label: "Mandar cotización", icon: "whatsapp", plain: true };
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
  const { requests } = useOrderRequests(order.id);
  const sentPhotos = useMemo(() => requests.flatMap((request) => request.files), [requests]);
  const draft = written || initial;
  const receipt = draft.receipt === undefined ? invoice?.receipt_reference || null : draft.receipt;
  const isReturned = invoice?.status === INVOICE_STATUS.RETURNED;
  // Control de caja already has it, so there is no draft: what is saved is what it confirms.
  const isSent = invoice?.status === INVOICE_STATUS.SENT;

  const change = (patch) => {
    setProblem("");
    setWritten((current) => ({ ...(current || initial), ...patch }));
  };
  const hasUnsaved = Boolean(written) || uploading;
  useBeforeUnload(useCallback((event) => { if (hasUnsaved) event.preventDefault(); }, [hasUnsaved]));

  const isRemote = isPaidRemotely(draft.location) && !draft.isFree;
  const check = checkInvoiceDraft(draft, { hasClient: Boolean(order.client_id), hasReceipt: Boolean(receipt) });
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
  const discard = () => {
    if (invoice) onDiscard();
    else {
      setWritten(null);
      onBack();
    }
  };

  // With more products than an express one takes, it is sent as a normal order.
  const gaps = describeDesignerGaps(getDesignerGaps(draft.lines.length > MAX_EXPRESS_PRODUCTS ? { ...order, express: null } : order));
  const lacks = gaps && `Completa primero la orden. ${gaps}`;
  const reason = uploading ? "Espera a que suba el comprobante" : check.problem || lacks || (isSent && !written ? "Todavía no cambias nada" : "");
  const whatsApp = buildClientWhatsAppUrl(order.client_contact);
  const actions = [
    ...(whatsApp && !draft.isFree ? [{ ...QUOTE_ACTION, disabled: check.badNumber || !check.total }] : []),
    { ...SAVE_ACTION, label: isReturned ? "Guardar cambios" : SAVE_ACTION.label, disabled: busy || uploading || (!written && Boolean(invoice)) },
  ];
  const runAction = (action) => {
    if (action.key === "save") void save(false);
    else if (action.key === "quote") window.open(`${whatsApp}?text=${encodeURIComponent(getQuoteMessage(order, draft, check))}`, "_blank", "noopener,noreferrer");
    else discard();
  };
  return (
    <WorkPage
      title={getInvoiceName(invoice)}
      tags={getTags(order, invoice)}
      documentTitle={`${getInvoiceName(invoice)} · ${order.client_name}`}
      subject={invoice}
      actions={isSent ? [] : actions}
      menu={invoice || written ? [{ key: "discard", label: isReturned || isSent ? "Anular factura" : "Descartar borrador", icon: "cancel", danger: true }] : []}
      menuName="la factura"
      onAction={runAction}
      backLabel="Regresar a la orden"
      onBack={onBack}
    >
      {isReturned && <BoardNote role="status"><b>Control de caja la devolvió.</b> {invoice.return_reason}</BoardNote>}
      {problem && <BoardNote>{problem}</BoardNote>}
      <div className="op-grid">
        <div className="op-work">
          <OrderPageCard title="Productos y servicios" className="op-wide">
            <InvoiceLines lines={draft.lines} disabled={busy} onChange={(lines) => change({ lines })} />
          </OrderPageCard>
          <OrderPageCard title="El pago" className="op-wide">
            <div className="iv-two">
              <ChoiceField label="¿Dónde paga el cliente?" value={draft.isFree ? NO_CHARGE : draft.location} options={CHARGE_OPTIONS} disabled={busy} onChange={(place) => change(place === NO_CHARGE ? { isFree: true } : { isFree: false, location: place })} />
              {draft.isFree && <TextField label="¿Por qué no se cobra?" placeholder="Ej. Garantía del letrero anterior" maxLength={300} value={draft.freeReason} disabled={busy} onChange={(freeReason) => change({ freeReason })} />}
              {isRemote && <ChoiceField label="¿Cuánto pagó?" value={draft.plan} options={CLAIM_OPTIONS} disabled={busy} onChange={(plan) => change({ plan })} />}
              {!isRemote && !draft.isFree && <BoardNote tone="quote" role="note">En caja reciben el dinero y confirman el pago.</BoardNote>}
              {isRemote && draft.plan === "partial" && (
                <div className="iv-wide">
                  <TextField label="Monto que pagó" inputMode="decimal" placeholder="0" value={draft.amount} invalid={check.field === "amount" && Boolean(draft.amount)} disabled={busy} onChange={(amount) => change({ amount })} />
                </div>
              )}
              {isRemote && draft.plan !== "credit" && (
                <ReceiptField reference={receipt} sent={sentPhotos} disabled={busy} onUpload={onUploadReceipt} onChange={(saved) => change({ receiptId: saved.fileId, receipt: saved.storedUrl })} onBusyChange={setUploading} />
              )}
              {!draft.isFree && <TextField label="Descuento (opcional)" inputMode="decimal" placeholder="0" value={draft.discount} invalid={check.field === "discount"} disabled={busy} onChange={(discount) => change({ discount })} />}
              <TextField label="Nota para Control de caja (opcional)" placeholder="Ej. Paga el resto cuando recoja" maxLength={1000} value={draft.note} disabled={busy} onChange={(note) => change({ note })} />
            </div>
          </OrderPageCard>
        </div>
        <aside className="op-side">
          <OrderSummary
            summary={{ eyebrow: "Total de la factura", title: formatMoney(check.total), detail: reason && `${reason}.` }}
            facts={isRemote
              ? [{ label: "Pagó por WhatsApp", value: formatMoney(check.now) }, { label: "Queda pendiente", value: formatMoney(check.left) }]
              : [draft.isFree ? { label: "La aprueba", value: "Administración" } : { label: "Paga", value: "En el local" }]}
            primary={{ key: "send", label: isSent ? "Guardar cambios" : "Enviar a Control de caja", disabled: Boolean(reason), reason }}
            onPrimary={() => void save(true)}
            busy={busy}
          />
          <OrderClientCard order={order} hasReferences={false} facts={[["Nombre", order.client_name], ["Vendió", seller]]} />
        </aside>
      </div>
    </WorkPage>
  );
}
