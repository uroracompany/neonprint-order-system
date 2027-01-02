// One invoice for Control de caja (ADR 0023), with everything in one place: what it charges, the code of the other system, the payment
// and the work. Confirming it sends its order to Producción. Mount it with the invoice's id as key, inside BoardPage.
// - userId: who looks. isAdmin: Administración, who also approves what is not charged. people: as in InvoicePage.
// - onRegister(code), onCollect(payment), onPass() and onAttach(fileId) answer { problem }. onUploadReceipt: as in ReceiptField.
import { useState } from "react";
import { useOpenInvoice } from "../../hooks/useOpenInvoice";
import { INVOICE_STATUS, checkPaymentDraft, getPaymentDraft, isChangedAfterCode, isFree, isInvoiceAuthorized, isInvoiceCollectable, isRegistered, isWaitingToPass } from "../../utils/invoiceRules";
import { getCodeAction, getInvoiceNote, getOrderPlace, getWaitingNote, isPaymentClaimed } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import InvoicePage from "../invoices/InvoicePage";
import InvoiceRecordCard from "../invoices/InvoiceRecordCard";
import ReceiptField from "../invoices/ReceiptField";
import OrderFilesCard from "../orders/OrderFilesCard";
import BoardNote from "../workbench/BoardNote";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";

const CONFIRM = { key: "collect", label: "Confirmar y pasar a Producción", busyLabel: "Confirmando…" };

const START = { key: "start", label: "Registrar otro pago", icon: "cash" };
// As the cards of files read them.
const getOrderFiles = ({ files }) => (files || []).map(({ name, area, type, person, ...file }) => ({
  ...file, public_label: name, production_area_code: area, print_type: type, person_name: person,
}));

function getPrimary(invoice, draft) {
  if (invoice.status === INVOICE_STATUS.SENT) return CONFIRM;
  if (isWaitingToPass(invoice) && !draft) return { key: "pass", label: "Terminar de pasar", busyLabel: "Pasando…" };
  if (!draft) return { key: "start", label: invoice.status === INVOICE_STATUS.PARTIAL ? "Cobrar el resto" : "Registrar otro pago" };
  return { key: "collect", label: draft.mode === "credit" ? "Dar crédito" : "Registrar pago", busyLabel: "Guardando…" };
}

// What the button waits for, or empty.
function getReason(invoice, { check, uploading, isAdmin }) {
  const { order } = invoice;
  if (order?.operational_status === "blocked") return "La orden está bloqueada";
  if (isFree(invoice) && !isAdmin) return "Una orden sin cobro la aprueba Administración";
  if (uploading) return "Espera a que suba la foto";
  if (check) return check.problem;
  return isWaitingToPass(invoice) && order.missing?.length ? getWaitingNote(order).replace(/\.$/, "") : "";
}

// How it was left, and where its order went.
const getNote = (invoice) => [isInvoiceAuthorized(invoice) && getOrderPlace(invoice), getInvoiceNote(invoice)].filter(Boolean).join(". ");

function getDetail(invoice, isAdmin) {
  if (invoice.status !== INVOICE_STATUS.SENT) return isWaitingToPass(invoice) ? getWaitingNote(invoice.order) : getNote(invoice);
  if (isFree(invoice)) return isAdmin ? "No se cobra nada: al aprobarla pasa sola a Producción." : "";
  return `${isPaymentClaimed(invoice) ? "Comprueba que el dinero llegó. " : ""}Al confirmarlo, la orden pasa sola a Producción.`;
}

export default function ConfirmInvoicePage({ invoice, userId, isAdmin = false, menu, busy, onAction, onRegister, onCollect, onPass, onAttach, onUploadReceipt, onBack, backLabel, people = null }) {
  const { order } = invoice;
  const isFirst = invoice.status === INVOICE_STATUS.SENT;
  // Null after a payment: the page shows how the invoice was left, and another one starts only when it is asked for.
  const [draft, setDraft] = useState(() => (isFirst ? getPaymentDraft(invoice) : null));
  const [problem, setProblem] = useState("");
  const [uploading, setUploading] = useState(false);
  useOpenInvoice(isFirst ? invoice.id : null);
  // A confirmation that was undone starts again.
  const written = isInvoiceCollectable(invoice) ? draft || (isFirst ? getPaymentDraft(invoice) : null) : null;
  const check = written && checkPaymentDraft(invoice, written);
  const canAct = isInvoiceCollectable(invoice) || isWaitingToPass(invoice);
  const reason = getReason(invoice, { check, uploading, isAdmin });
  const isWithOther = Boolean(invoice.reviewing_by_name) && invoice.reviewing_by !== userId;

  const change = (patch) => {
    setProblem("");
    setDraft({ ...written, ...patch });
  };
  // Says beside the button why a step was not saved.
  const run = async (step) => {
    setProblem("");
    const answer = await step();
    if (answer.problem) setProblem(answer.problem);
    return !answer.problem;
  };
  const collect = async () => {
    const saved = await run(() => onCollect({
      mode: written.mode,
      amount: check.receives,
      method: check.needsMethod ? written.method : null,
      reference: check.needsMethod ? written.reference.trim() : "",
      code: check.needsCode ? written.code.trim() : "",
      receiptId: check.needsReceipt ? written.receipt.fileId : null,
    }));
    if (saved) setDraft(null);
  };
  const handle = (action) => {
    const { key } = action;
    if (key === "start") setDraft(getPaymentDraft(invoice));
    else if (key === "pass") void run(onPass);
    else if (key === "collect") void collect();
    else onAction(action, invoice);
  };

  const notices = [
    isWithOther && <BoardNote key="other" role="status">{invoice.reviewing_by_name} tiene abierta esta orden. Sigue con otra, para no registrarla dos veces.</BoardNote>,
    isChangedAfterCode(invoice) && <BoardNote key="changed"><b>Cambió después de registrarla con el código {invoice.billing_code}.</b> Corrígela en el otro sistema y guarda su código otra vez.</BoardNote>,
    isFree(invoice) && <BoardNote key="free" role="note"><b>Sin cobro.</b> {invoice.free_reason}</BoardNote>,
    isInvoiceAuthorized(invoice) && !isFree(invoice) && !invoice.billing_code && (
      <BoardNote key="code" action={{ label: getCodeAction(invoice).label, onClick: () => onAction(getCodeAction(invoice), invoice) }}>Esta factura no tiene código de facturación.</BoardNote>
    ),
  ];
  return (
    <InvoicePage
      invoice={invoice}
      // Whoever paid a part pays the rest also while the order waits.
      menu={[...(isWaitingToPass(invoice) && isInvoiceCollectable(invoice) && !written ? [START] : []), ...menu]}
      onAction={handle}
      backLabel={backLabel}
      onBack={onBack}
      summary={{
        eyebrow: isRegistered(invoice) ? `Registrada con el código ${invoice.billing_code}` : "Total de la factura",
        title: formatMoney(invoice.total),
        detail: canAct ? (reason && `${reason}.`) || getDetail(invoice, isAdmin) : getNote(invoice),
        problem,
      }}
      facts={check && !isFree(invoice) ? [
        ...(isFirst ? [] : [{ label: "Pagado", value: formatMoney(invoice.paid) }]),
        { label: "Recibes ahora", value: formatMoney(check.receives) },
        { label: written.mode === "credit" ? "Queda a crédito" : "Queda pendiente", value: formatMoney(check.left) },
      ] : undefined}
      primary={canAct ? { ...getPrimary(invoice, written), disabled: Boolean(reason), reason } : null}
      onPrimary={handle}
      busy={busy}
      people={people}
      clientFacts={people ? [] : [["Vendió", order?.seller_name], ["La envió", invoice.owner_name]]}
      notice={notices}
    >
      {check && !isFree(invoice) && (
        <InvoiceRecordCard
          invoice={invoice}
          draft={written}
          check={check}
          busy={busy}
          onChange={change}
          onRegister={() => void run(() => onRegister(written.code.trim()))}
          onUploadReceipt={onUploadReceipt}
          onUploading={setUploading}
        />
      )}
      {(isFirst || isInvoiceAuthorized(invoice)) && !isFree(invoice) && (
        <OrderPageCard title="Factura oficial (opcional)" className="op-wide">
          <ReceiptField
            label="Le llega a quien atiende al cliente"
            name="Factura oficial"
            kind="official"
            reference={invoice.official_reference}
            disabled={busy}
            // The photo of the payment goes first.
            takesPaste={!check?.needsReceipt}
            onUpload={onUploadReceipt}
            onChange={({ fileId }) => void run(() => onAttach(fileId))}
            onBusyChange={setUploading}
          />
        </OrderPageCard>
      )}
      {isFirst && order && (
        <>
          <OrderWorkCard order={order} readOnly value={order.description || ""} empty={{ title: "Sin descripción" }} />
          <OrderPageCard title="Voucher"><OrderVoucher order={order} empty={{ title: order.express ? "Una express no lo lleva" : "Sin voucher" }} /></OrderPageCard>
          <OrderFilesCard order={{ order_production_files: getOrderFiles(order) }} empty={{ title: "Sin archivos" }} />
        </>
      )}
    </InvoicePage>
  );
}
