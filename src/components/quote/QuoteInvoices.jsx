// The invoices of Caja: the list, the page of the one that is open and the window that sends one back. It is always mounted,
// because an invoice also opens from Créditos and from the bell.
// - list: useInvoiceList. open: the invoice that is open, or null. isShown: its list is the one in sight.
// - header: { list, page, bell }, props of BoardHeader for the list and for the page, and its bell.
// - onSaved(): something changed. onMessage: showToast.
import { useState } from "react";
import { collectInvoice, getInvoiceError, isInvoiceStale, returnInvoice } from "../../services/invoicesService";
import { INVOICE_STATUS, isInvoiceAuthorized } from "../../utils/invoiceRules";
import { getInvoiceName, getReturnAction } from "../../utils/invoiceView";
import NewOrderBadge from "../orders/NewOrderBadge";
import InvoiceBoard from "../invoices/InvoiceBoard";
import BoardPage from "../workbench/orderboard/BoardPage";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import CollectInvoicePage from "./CollectInvoicePage";

const RETURN_REASONS = ["El pago no ha llegado", "El monto no coincide", "Falta el comprobante"];

export default function QuoteInvoices({ list, filters, onFiltersChange, isShown, covered, open, isOpening, userId, header, newOrders, onOpen, onClose, onSaved, onMessage }) {
  const [returning, setReturning] = useState(null);
  const [saving, setSaving] = useState(false);

  // Runs one step; "" or why it was not saved.
  const run = async (request, failure) => {
    setSaving(true);
    const { error } = await request();
    // Also after an error: if someone changed it first, the person sees the new version.
    await onSaved();
    setSaving(false);
    return error ? { problem: getInvoiceError(error, failure, "quote-invoices"), isStale: isInvoiceStale(error) } : { problem: "" };
  };
  const collect = async (invoice, payment) => {
    const isFirst = invoice.status === INVOICE_STATUS.SENT;
    const answer = await run(() => collectInvoice(invoice, payment), "No se pudo registrar el pago.");
    if (!answer.problem) onMessage(isFirst ? `Factura ${invoice.code} autorizada` : "Pago registrado");
    return answer;
  };
  const sendBack = async (reason) => {
    const { problem, isStale } = await run(() => returnInvoice(returning, reason), "No se pudo devolver la factura.");
    if (!problem || isStale) setReturning(null);
    if (problem) {
      onMessage(problem, "error");
      return;
    }
    onMessage(`Factura ${returning.code} devuelta`);
    if (open) onClose();
  };
  const handleAction = (action, invoice) => (action.key === "return" ? setReturning(invoice) : onOpen(invoice));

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
            screen="quote-invoices"
            collects
            getBadge={(invoice) => invoice.status === INVOICE_STATUS.SENT && newOrders[invoice.order_id] && <NewOrderBadge />}
            onAction={handleAction}
            busy={saving}
          />
        </BoardPage>
      )}
      {(open || isOpening) && (
        <BoardPage key={open?.id || "opening"} header={{ ...header.page, notifications: header.bell }}>
          {open ? (
            <CollectInvoicePage
              invoice={open}
              menu={open.status === INVOICE_STATUS.SENT ? [getReturnAction(open)] : []}
              busy={saving}
              onAction={handleAction}
              onCollect={(payment) => collect(open, payment)}
              onBack={onClose}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {returning && !isInvoiceAuthorized(returning) && (
        <ReasonWindow
          order={{ id: returning.order_id, client_name: returning.client_name }}
          title={`${returnAction.label}: ${getInvoiceName(returning).toLowerCase()}`}
          question="¿Qué hace falta?"
          reasons={RETURN_REASONS}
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
