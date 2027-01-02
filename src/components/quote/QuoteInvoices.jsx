// The invoices of Control de caja: the list, the page of the one that is open and the windows that send one back, correct it or undo
// its confirmation. It is always mounted, because an invoice also opens from Créditos and from the bell.
// - list: useInvoiceList, or nothing when only one is opened (CollectOrderInvoice). open: the invoice that is open, or null. isShown: its list is the one in sight.
// - header: { list, page, bell }, props of BoardHeader for the list and for the page, and its bell.
// - isAdmin: Administración, who also corrects one that was collected and approves what is not charged. people, backLabel: as in
//   ConfirmInvoicePage. bar: goes over the open invoice. onReturned(): it was sent back.
// - onSaved(): something changed. onMessage: showToast.
import { useState } from "react";
import {
  attachOfficialInvoice,
  collectInvoice,
  getInvoiceError,
  isInvoiceStale,
  passConfirmedOrder,
  registerInvoice,
  returnInvoice,
  undoConfirmation,
  uploadReceipt,
} from "../../services/invoicesService";
import { INVOICE_STATUS, canChangeBillingCode, canCorrectCollected, canCorrectSent, canUndoConfirmation } from "../../utils/invoiceRules";
import { CORRECT_ACTION, UNDO_ACTION, getCodeAction, getInvoiceName, getReturnAction } from "../../utils/invoiceView";
import { isOrderStale } from "../../utils/orderStale";
import { waitBriefly } from "../../utils/waitBriefly";
import NewOrderBadge from "../orders/NewOrderBadge";
import BillingCodeWindow from "../invoices/BillingCodeWindow";
import CorrectInvoiceWindow from "../invoices/CorrectInvoiceWindow";
import InvoiceBoard from "../invoices/InvoiceBoard";
import BoardPage from "../workbench/orderboard/BoardPage";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import ConfirmInvoicePage from "./ConfirmInvoicePage";

const RETURN_REASONS = ["El precio no es el correcto", "El pago no ha llegado", "El monto no coincide", "Falta algo que cobrar"];
const UNDO_REASONS = ["El pago no llegó", "El monto no era ese", "Se confirmó la orden equivocada"];

export default function QuoteInvoices({ list, filters, onFiltersChange, isShown, covered, open, isOpening, userId, header, newOrders, onOpen, onClose, onSaved, onMessage, isAdmin = false, people, backLabel = "Regresar a las órdenes", bar = null, onReturned = onClose }) {
  // The window over the list or the page: { key, invoice }. `key` is the action that opened it.
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const closeDialog = () => setDialog(null);
  const windowOf = (key) => (dialog?.key === key ? dialog.invoice : null);

  // Runs one step and says at once how it went: { problem }, "" or why it was not saved. The buttons wait for the new version when
  // there is one; after any other error, the person can try again right away.
  const run = async (request, failure, done) => {
    setSaving(true);
    const { error } = await request();
    const isStale = isInvoiceStale(error) || isOrderStale(error);
    if (!error) onMessage(done);
    const reading = onSaved();
    if (isStale) await reading;
    else if (!error) await waitBriefly(reading);
    setSaving(false);
    return error ? { problem: getInvoiceError(error, failure, "quote-invoices"), isStale } : { problem: "" };
  };
  const collect = (invoice, payment) => run(
    () => collectInvoice(invoice, payment),
    "No se pudo registrar el pago.",
    invoice.status === INVOICE_STATUS.SENT ? "Pago confirmado" : "Pago registrado"
  );
  // Of a window: it stays open with what was written, unless the invoice is another one now.
  const runWindow = async (request, failure, done) => {
    const { problem, isStale } = await run(request, failure, done);
    if (!problem || isStale) closeDialog();
    if (problem) onMessage(problem, "error");
    return !problem;
  };
  const sendBack = async (reason) => {
    const { invoice } = dialog;
    const saved = await runWindow(() => returnInvoice(invoice, reason), "No se pudo devolver la orden.", `Factura ${invoice.code} devuelta`);
    if (saved && open) onReturned();
  };
  const undo = (reason) => runWindow(() => undoConfirmation(dialog.invoice, reason), "No se pudo deshacer la confirmación.", "Confirmación deshecha. La orden vuelve a estar por confirmar");
  const handleAction = (action, invoice) => {
    if (action.key === "view") onOpen(invoice);
    else setDialog({ key: action.key, invoice });
  };
  const getMenu = (invoice) => [
    ...(canCorrectSent(invoice) || (isAdmin && canCorrectCollected(invoice)) ? [CORRECT_ACTION] : []),
    ...(invoice.status === INVOICE_STATUS.SENT ? [getReturnAction(invoice)] : []),
    ...(canChangeBillingCode(invoice) ? [getCodeAction(invoice)] : []),
    ...(canUndoConfirmation(invoice, { isAdmin }) ? [UNDO_ACTION] : []),
  ];

  const returning = windowOf("return");
  const undoing = windowOf("undo");
  const toOrder = (invoice) => ({ id: invoice.order_id, client_name: invoice.client_name });
  return (
    <>
      {isShown && (
        <BoardPage covered={covered} header={{ ...header.list, notifications: !covered && header.bell }}>
          <InvoiceBoard
            list={list}
            filters={filters}
            onFiltersChange={onFiltersChange}
            userId={userId}
            screen="quote-invoices"
            collects
            getBadge={(invoice) => invoice.status === INVOICE_STATUS.SENT && newOrders?.[invoice.order_id] && <NewOrderBadge at={newOrders[invoice.order_id].assigned_at} />}
            onAction={handleAction}
            busy={saving}
          />
        </BoardPage>
      )}
      {(open || isOpening) && (
        <BoardPage key={open?.id || "opening"} header={{ ...header.page, notifications: header.bell }}>
          {bar}
          {open ? (
            <ConfirmInvoicePage
              invoice={open}
              userId={userId}
              isAdmin={isAdmin}
              menu={getMenu(open)}
              busy={saving}
              onAction={handleAction}
              onRegister={(code) => run(() => registerInvoice(open, code), "No se pudo guardar el código.", "Código guardado. Falta el pago")}
              onCollect={(payment) => collect(open, payment)}
              onPass={() => run(() => passConfirmedOrder(open.order), "No se pudo pasar a Producción.", "La orden pasó a Producción")}
              onAttach={(fileId) => run(() => attachOfficialInvoice(open, fileId), "No se pudo guardar la factura oficial.", "Factura oficial guardada")}
              onUploadReceipt={(file, onProgress) => uploadReceipt(open.order_id, file, onProgress)}
              onBack={onClose}
              backLabel={backLabel}
              people={people}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {open && windowOf("code") && <BillingCodeWindow invoice={open} onSaved={onSaved} onMessage={onMessage} onClose={closeDialog} />}
      {open && windowOf("correct") && <CorrectInvoiceWindow invoice={open} onSaved={onSaved} onMessage={onMessage} onClose={closeDialog} />}
      {returning && (
        <ReasonWindow
          order={toOrder(returning)}
          title={`${getReturnAction(returning).label}: ${getInvoiceName(returning).toLowerCase()}`}
          question="¿Qué hace falta?"
          reasons={RETURN_REASONS}
          hint={`La orden y su factura regresan a ${returning.owner_name || "quien la envió"} con este motivo. No se cobra nada.${returning.billing_code ? ` Anúlala también en el otro sistema, donde tiene el código ${returning.billing_code}.` : ""}`}
          confirmLabel={getReturnAction(returning).label}
          busyLabel="Devolviendo…"
          stage="quote"
          onTop
          busy={saving}
          onClose={closeDialog}
          onConfirm={sendBack}
        />
      )}
      {undoing && (
        <ReasonWindow
          order={toOrder(undoing)}
          title={`Deshacer la confirmación: ${getInvoiceName(undoing).toLowerCase()}`}
          question="¿Por qué se deshace?"
          reasons={UNDO_REASONS}
          hint="La orden sale de Producción y vuelve a estar por confirmar. El pago queda anotado como devuelto, y quien la diseñó y quienes la iban a producir reciben el aviso."
          confirmLabel="Deshacer confirmación"
          busyLabel="Deshaciendo…"
          danger
          stage="quote"
          onTop
          busy={saving}
          onClose={closeDialog}
          onConfirm={undo}
        />
      )}
    </>
  );
}
