// The invoice of an order for whoever has the order (its designer, or whoever attends one without a designer): writes it while it
// can, and then only shows it. Mount it with the order's id as key, inside BoardPage.
// - invoice: the one of useOrderInvoices, or null. canWrite: canWriteInvoice. onSaved(): the order and its invoice changed.
// - share: whoever attends the client sends it to its client by WhatsApp. isAdmin: Administración also corrects the one that nobody confirmed, and
//   voids or corrects one with payments.
import { useState } from "react";
import { useInvoiceDetail } from "../../hooks/useOrderInvoices";
import { getInvoiceError, isInvoiceStale, saveInvoice, takeBackInvoice, uploadReceipt, voidInvoice } from "../../services/invoicesService";
import { buildClientWhatsAppUrl } from "../../utils/clientWhatsApp";
import { TAKE_BACK_ACTION } from "../../utils/designerOrderView";
import { INVOICE_STATUS, canAdminVoidInvoice, canCorrectCollected, canTakeBack, canVoidInvoice, isInvoiceAuthorized } from "../../utils/invoiceRules";
import { CORRECT_ACTION, PRINT_ACTION, getInvoiceMessage } from "../../utils/invoiceView";
import { waitBriefly } from "../../utils/waitBriefly";
import BoardNote from "../workbench/BoardNote";
import ConfirmWindow from "../workbench/ConfirmWindow";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import CorrectInvoiceWindow from "./CorrectInvoiceWindow";
import InvoiceEditorPage from "./InvoiceEditorPage";
import InvoicePage from "./InvoicePage";

const VOID_REASONS = ["El cliente cambió el pedido", "Hay un precio equivocado", "Se hizo para otra orden"];
const SHARE_ACTION = { key: "share", label: "Enviar por WhatsApp", icon: "whatsapp", plain: true };

export default function OrderInvoice({ order, invoice, actorId, canWrite, share = false, isAdmin = false, onBack, onSaved, onMessage }) {
  const { invoice: detail, isLatest, failed, retry } = useInvoiceDetail(invoice);
  const [busy, setBusy] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isCorrecting, setIsCorrecting] = useState(false);

  // Runs one step; "" or why it was not saved.
  const run = async (request, failure) => {
    setBusy(true);
    const { data, error } = await request();
    // Also after an error: if someone changed it first, the person sees the new version.
    await (error ? onSaved() : waitBriefly(onSaved()));
    setBusy(false);
    const problem = error ? getInvoiceError(error, failure, "order-invoice") : "";
    // The form starts again with the new version, so its own message would be lost.
    if (isInvoiceStale(error)) onMessage(problem, "error");
    return { data, problem };
  };
  const save = async (input, send) => {
    const { data, problem } = await run(() => saveInvoice({ order, invoice, input, send }), send ? "No se pudo enviar la orden." : "No se pudo guardar la factura.");
    if (problem) return { problem };
    const sent = invoice?.status === INVOICE_STATUS.SENT ? "corregida" : "enviada a Control de caja";
    onMessage(send ? `Factura ${data.code} ${sent}` : "Factura guardada");
    if (send) onBack();
    return {};
  };
  const takeBack = async () => {
    const { problem } = await run(() => takeBackInvoice(invoice), "No se pudo traer de vuelta la orden.");
    onMessage(problem || "La orden volvió a Diseño", problem ? "error" : undefined);
  };
  const leave = async (reason) => {
    const { problem } = await run(() => voidInvoice(invoice, reason), "No se pudo anular la factura.");
    if (problem) {
      onMessage(problem, "error");
      return;
    }
    setIsLeaving(false);
    onMessage(invoice.code ? `Factura ${invoice.code} anulada` : "Borrador descartado");
    onBack();
  };

  if (failed) {
    return <div className="ob-root op"><BoardNote action={{ label: "Reintentar", onClick: retry }}>No se pudo abrir la factura. Revisa tu conexión.</BoardNote></div>;
  }
  if (invoice && !detail) return <OrderPageLoading />;

  const canVoid = canVoidInvoice(invoice, { actorId, canWrite }) || (isAdmin && canAdminVoidInvoice(invoice && { ...invoice, order }));
  const collected = detail && { ...detail, order };
  const canCorrect = isAdmin && canCorrectCollected(collected);
  const isDraft = invoice?.status === INVOICE_STATUS.DRAFT;
  const whatsApp = share && detail && buildClientWhatsAppUrl(detail.client_phone);
  return (
    <>
      {canWrite ? (
        // Another version starts the form again, unless something was written.
        <InvoiceEditorPage
          key={detail ? `${detail.id}-${detail.version}` : "new"}
          order={order}
          invoice={detail}
          busy={busy || (Boolean(invoice) && !isLatest)}
          onSave={save}
          onUploadReceipt={(file, onProgress) => uploadReceipt(order.id, file, onProgress)}
          onDiscard={() => setIsLeaving(true)}
          onBack={onBack}
        />
      ) : (
        <InvoicePage
          invoice={detail}
          actions={[PRINT_ACTION, ...(whatsApp ? [SHARE_ACTION] : []), ...(canTakeBack(order, invoice, actorId) ? [{ ...TAKE_BACK_ACTION, disabled: busy }] : [])]}
          menu={[...(canCorrect ? [CORRECT_ACTION] : []), ...(canVoid ? [{ key: "void", label: "Anular factura", icon: "cancel", danger: true }] : [])]}
          onAction={(action) => {
            if (action.key === "share") window.open(`${whatsApp}?text=${encodeURIComponent(getInvoiceMessage(detail))}`, "_blank", "noopener,noreferrer");
            else if (action.key === "correct") setIsCorrecting(true);
            else if (action.key === TAKE_BACK_ACTION.key) void takeBack();
            else setIsLeaving(true);
          }}
          backLabel="Regresar a la orden"
          onBack={onBack}
          busy={busy}
          hasOfficial
        />
      )}
      {isCorrecting && <CorrectInvoiceWindow invoice={collected} onSaved={onSaved} onMessage={onMessage} onClose={() => setIsCorrecting(false)} />}
      {isLeaving && isDraft && (
        <ConfirmWindow title="¿Descartar este borrador?" hint="Se borra lo que escribiste en la factura. La orden no cambia." confirmLabel="Descartar" busyLabel="Descartando…" danger busy={busy} onConfirm={() => leave("")} onClose={() => setIsLeaving(false)} />
      )}
      {isLeaving && !isDraft && (
        <ReasonWindow
          order={order}
          title={`Anular la factura ${invoice.code}`}
          question="¿Por qué la anulas?"
          reasons={VOID_REASONS}
          hint={isInvoiceAuthorized(invoice)
            ? "Ya tiene un pago registrado: acuerda con el cliente qué hacer con ese dinero. La orden regresa a quien la lleva para hacerle otra factura."
            : "La orden regresa a quien la lleva para hacerle otra factura. Esta se conserva en el historial."}
          confirmLabel="Anular factura"
          busyLabel="Anulando…"
          danger
          onTop
          busy={busy}
          onClose={() => setIsLeaving(false)}
          onConfirm={leave}
        />
      )}
    </>
  );
}
