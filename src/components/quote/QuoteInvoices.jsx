// The invoices of Caja and of Control de facturación: the list, the page of the one that is open and the windows that send one back or
// correct it. It is always mounted, because an invoice also opens from Créditos and from the bell. One in review opens in its own page
// for both: when nobody is in Control, Caja writes the code.
// - reviews: this is Control, which never collects.
// - list: useInvoiceList, or nothing when only one is opened (CollectOrderInvoice). open: the invoice that is open, or null. isShown: its list is the one in sight.
// - header: { list, page, bell }, props of BoardHeader for the list and for the page, and its bell.
// - canCorrect: Administración also corrects one that was collected. canCredit, people, backLabel: as in CollectInvoicePage. bar: goes over the open invoice. onReturned(): it was sent back.
// - onSaved(): something changed. onMessage: showToast.
import { useState } from "react";
import { collectInvoice, getInvoiceError, isInvoiceStale, returnInvoice, reviewInvoice, uploadReceipt } from "../../services/invoicesService";
import { INVOICE_STATUS, canChangeBillingCode, canCorrectCollected, canCorrectInReview, isInReview, isInvoiceAuthorized } from "../../utils/invoiceRules";
import { CORRECT_ACTION, getCodeAction, getInvoiceName, getReturnAction, isExpressToCollect } from "../../utils/invoiceView";
import { waitBriefly } from "../../utils/waitBriefly";
import ReviewInvoicePage from "../billing/ReviewInvoicePage";
import CollectExpressWindow from "../express/CollectExpressWindow";
import ExpressTag from "../express/ExpressTag";
import NewOrderBadge from "../orders/NewOrderBadge";
import BillingCodeWindow from "../invoices/BillingCodeWindow";
import CorrectInvoiceWindow from "../invoices/CorrectInvoiceWindow";
import InvoiceBoard from "../invoices/InvoiceBoard";
import BoardPage from "../workbench/orderboard/BoardPage";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import CollectInvoicePage from "./CollectInvoicePage";

const RETURN_REASONS = ["El pago no ha llegado", "El monto no coincide", "Falta el comprobante"];
const REVIEW_REASONS = ["El precio no es el correcto", "Falta algo que cobrar", "El comprobante no coincide"];

function getAuthorizedMessage({ code, order }) {
  if (!order?.express) return `Factura ${code} autorizada`;
  return order.is_ready ? `Factura ${code} cobrada. La orden pasó a Producción` : `Factura ${code} cobrada. Diseño completa lo que falta`;
}

export default function QuoteInvoices({ list, filters, onFiltersChange, isShown, covered, open, isOpening, userId, header, newOrders, onOpen, onClose, onSaved, onMessage, reviews = false, canCorrect = false, canCredit, people, backLabel = "Regresar a las facturas", bar = null, onReturned = onClose }) {
  const [returning, setReturning] = useState(null);
  // The express invoice that is collected over the list, and what the list says about it now.
  const [collectingId, setCollectingId] = useState(null);
  const collecting = list?.all.find((invoice) => invoice.id === collectingId && isExpressToCollect(invoice));
  const [isCoding, setIsCoding] = useState(false);
  const [isCorrecting, setIsCorrecting] = useState(false);
  const [saving, setSaving] = useState(false);

  // Runs one step and says at once how it went: { problem }, "" or why it was not saved. The buttons wait for the new version when
  // there is one; after any other error, the person can try again right away.
  const run = async (request, failure, done) => {
    setSaving(true);
    const { error } = await request();
    if (!error) onMessage(done);
    const reading = onSaved();
    if (isInvoiceStale(error)) await reading;
    else if (!error) await waitBriefly(reading);
    setSaving(false);
    return error ? { problem: getInvoiceError(error, failure, "quote-invoices"), isStale: isInvoiceStale(error) } : { problem: "" };
  };
  const collect = async (invoice, payment) => {
    const isFirst = invoice.status === INVOICE_STATUS.SENT;
    return run(() => collectInvoice(invoice, payment), "No se pudo registrar el pago.", isFirst ? getAuthorizedMessage(invoice) : "Pago registrado");
  };
  const review = async (invoice, code) => {
    const answer = await run(() => reviewInvoice(invoice, code), "No se pudo guardar el código.", `Factura ${invoice.code} pasó a Caja`);
    if (!answer.problem && reviews) onClose();
    return answer;
  };
  const sendBack = async (reason) => {
    const { problem, isStale } = await run(() => returnInvoice(returning, reason), "No se pudo devolver la factura.", `Factura ${returning.code} devuelta`);
    if (!problem || isStale) setReturning(null);
    if (problem) {
      onMessage(problem, "error");
      return;
    }
    if (open) onReturned();
  };
  const handleAction = (action, invoice) => {
    if (action.key === "return") setReturning(invoice);
    else if (action.key === "code") setIsCoding(true);
    else if (action.key === "correct") setIsCorrecting(true);
    else if (action.key === "collect") setCollectingId(invoice.id);
    else onOpen(invoice);
  };
  const getMenu = (invoice) => [
    ...(canCorrectInReview(invoice) || (canCorrect && canCorrectCollected(invoice)) ? [CORRECT_ACTION] : []),
    ...(invoice.status === INVOICE_STATUS.SENT ? [getReturnAction(invoice)] : []),
    ...(canChangeBillingCode(invoice) ? [getCodeAction(invoice)] : []),
  ];

  const returnAction = returning && getReturnAction(returning);
  return (
    <>
      {isShown && (
        <BoardPage covered={covered} header={{ ...header.list, notifications: !covered && header.bell }}>
          <InvoiceBoard
            list={list}
            filters={filters}
            onFiltersChange={onFiltersChange}
            userId={userId}
            screen={reviews ? "billing-invoices" : "quote-invoices"}
            collects={!reviews}
            reviews={reviews}
            getBadge={(invoice) => (
              <>
                {invoice.status === INVOICE_STATUS.SENT && isInReview(invoice) === reviews && newOrders?.[invoice.order_id] && <NewOrderBadge at={newOrders[invoice.order_id].assigned_at} />}
                {invoice.order?.express && <>{" "}<ExpressTag /></>}
              </>
            )}
            onAction={handleAction}
            busy={saving}
          />
        </BoardPage>
      )}
      {(open || isOpening) && (
        <BoardPage key={open?.id || "opening"} header={{ ...header.page, notifications: header.bell }}>
          {bar}
          {!open && <OrderPageLoading />}
          {open && isInReview(open) && (
            <ReviewInvoicePage
              invoice={open}
              userId={userId}
              menu={getMenu(open)}
              busy={saving}
              onAction={handleAction}
              onReview={(code) => review(open, code)}
              onBack={onClose}
              backLabel={backLabel}
              people={people}
            />
          )}
          {open && !isInReview(open) && (
            <CollectInvoicePage
              invoice={open}
              collects={!reviews}
              menu={getMenu(open)}
              busy={saving}
              onAction={handleAction}
              onCollect={(payment) => collect(open, payment)}
              onUploadReceipt={(file, onProgress) => uploadReceipt(open.order_id, file, onProgress)}
              onBack={onClose}
              backLabel={backLabel}
              canCredit={canCredit}
              people={people}
            />
          )}
        </BoardPage>
      )}
      {open && isCoding && <BillingCodeWindow invoice={open} onSaved={onSaved} onMessage={onMessage} onClose={() => setIsCoding(false)} />}
      {open && isCorrecting && <CorrectInvoiceWindow invoice={open} onSaved={onSaved} onMessage={onMessage} onClose={() => setIsCorrecting(false)} />}
      {collecting && (
        <CollectExpressWindow
          key={collecting.id}
          invoice={collecting}
          busy={saving}
          onClose={() => setCollectingId(null)}
          onCollect={(payment) => collect(collecting, payment)}
          onReturn={() => setReturning(collecting)}
          onOpen={() => {
            setCollectingId(null);
            onOpen(collecting);
          }}
        />
      )}
      {returning && !isInvoiceAuthorized(returning) && (
        <ReasonWindow
          order={{ id: returning.order_id, client_name: returning.client_name }}
          title={`${returnAction.label}: ${getInvoiceName(returning).toLowerCase()}`}
          question="¿Qué hace falta?"
          reasons={isInReview(returning) ? REVIEW_REASONS : RETURN_REASONS}
          hint={`La factura y su orden regresan a ${returning.owner_name || "quien la envió"} con este motivo. No se cobra nada.`}
          confirmLabel={returnAction.label}
          busyLabel="Devolviendo…"
          stage="quote"
          onTop
          busy={saving}
          onClose={() => setReturning(null)}
          onConfirm={sendBack}
        />
      )}
    </>
  );
}
