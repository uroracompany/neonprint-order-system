// Facturas of the admin: the switch that decides how the orders reach Caja, every invoice and, in the page of one, the way to
// void it, correct it or change its billing code. Collecting belongs to Caja. `onMessage(type, text)`: the notice of Administración.
// `choice`: what goes over the list, to see something else.
import { useState } from "react";
import { useInvoiceAddress } from "../../hooks/useInvoiceAddress";
import { useInvoiceList, useListedInvoice } from "../../hooks/useInvoiceList";
import { getInvoiceError, isInvoiceStale, voidInvoice } from "../../services/invoicesService";
import { canAdminVoidInvoice, canChangeBillingCode, canCorrectCollected, isInvoiceAuthorized } from "../../utils/invoiceRules";
import { CORRECT_ACTION, INVOICE_LIST, PRINT_ACTION, getCodeAction } from "../../utils/invoiceView";
import BillingCodeWindow from "../invoices/BillingCodeWindow";
import CashCountWindow from "../invoices/CashCountWindow";
import CorrectInvoiceWindow from "../invoices/CorrectInvoiceWindow";
import InvoiceBoard from "../invoices/InvoiceBoard";
import InvoicePage from "../invoices/InvoicePage";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import InvoiceFlowCard from "./InvoiceFlowCard";

const VOID_REASONS = ["El cliente canceló el pedido", "Hay un monto equivocado", "Se cobró en otra factura"];

export default function AdminInvoicesModule({ userId, choice, onMessage }) {
  const [filters, setFilters] = useState(INVOICE_LIST);
  // "void", "code" or "correct", over the page of the invoice; "count", over the list.
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const list = useInvoiceList(userId, filters.search);
  const { id, open: openInvoice, close, leave } = useInvoiceAddress();
  const invoice = useListedInvoice(list, id, () => {
    onMessage("error", "No se encontró esa factura.");
    leave();
  });

  const sendVoid = async (reason) => {
    setBusy(true);
    const { error } = await voidInvoice(invoice, reason);
    // Also after an error: if someone changed it first, the person sees the new version.
    await list.refresh();
    setBusy(false);
    if (!error || isInvoiceStale(error)) setDialog(null);
    if (error) onMessage("error", getInvoiceError(error, "No se pudo anular la factura.", "admin-invoices"));
    else onMessage("success", `Factura ${invoice.code} anulada`);
  };

  if (id && !list.failed) {
    if (!invoice) return <OrderPageLoading />;
    return (
      <>
        <InvoicePage
          key={id}
          invoice={invoice}
          actions={[PRINT_ACTION]}
          menu={[
            ...(canCorrectCollected(invoice) ? [CORRECT_ACTION] : []),
            ...(canChangeBillingCode(invoice) ? [getCodeAction(invoice)] : []),
            ...(canAdminVoidInvoice(invoice) ? [{ key: "void", label: "Anular factura", icon: "cancel", danger: true }] : []),
          ]}
          onAction={(action) => setDialog(action.key)}
          backLabel="Regresar a las facturas"
          onBack={close}
          clientFacts={[["La hizo", invoice.owner_name], ["La autorizó", invoice.authorized_by_name]]}
        />
        {dialog === "code" && <BillingCodeWindow invoice={invoice} onSaved={list.refresh} onMessage={(text, tone = "success") => onMessage(tone, text)} onClose={() => setDialog(null)} />}
        {dialog === "correct" && <CorrectInvoiceWindow invoice={invoice} onSaved={list.refresh} onMessage={(text, tone) => onMessage(tone, text)} onClose={() => setDialog(null)} />}
        {dialog === "void" && (
          <ReasonWindow
            order={{ id: invoice.order_id, client_name: invoice.client_name }}
            title={`Anular la factura ${invoice.code}`}
            question="¿Por qué se anula?"
            reasons={VOID_REASONS}
            hint={isInvoiceAuthorized(invoice)
              ? "Ya tiene un pago registrado: acuerda con el cliente qué hacer con ese dinero. La orden regresa a quien la lleva para hacerle otra factura."
              : "La orden regresa a quien la lleva para hacerle otra factura. Esta se conserva en el historial."}
            confirmLabel="Anular factura"
            busyLabel="Anulando…"
            danger
            onTop
            busy={busy}
            onClose={() => setDialog(null)}
            onConfirm={sendVoid}
          />
        )}
      </>
    );
  }
  return (
    <>
      <div className="ob-root ad-bar">
        {choice}
        <button type="button" className="ob-pill" onClick={() => setDialog("count")}><BoardIcon name="cash" />Cuadre del día</button>
      </div>
      {dialog === "count" && <CashCountWindow onClose={() => setDialog(null)} />}
      {list.loaded && <div className="ob-root op iv-flow-place"><InvoiceFlowCard enabled={list.enabled} onChanged={list.refresh} onMessage={(text) => onMessage("success", text)} /></div>}
      <InvoiceBoard list={list} filters={filters} onFiltersChange={setFilters} userId={userId} screen="admin-invoices" onlyTable onAction={(_action, chosen) => openInvoice(chosen.id)} />
    </>
  );
}
