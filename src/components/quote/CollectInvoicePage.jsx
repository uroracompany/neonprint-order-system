// One invoice for Caja: what it charges, what the client pays now and, beside them, what is left and the button that registers
// it. The first payment also authorises the order. Mount it with the invoice's id as key, inside BoardPage.
// `onCollect(payment)` answers { problem }.
import { useState } from "react";
import { INVOICE_STATUS, checkPaymentDraft, getCollectModes, getPaymentDraft, isInvoiceCollectable } from "../../utils/invoiceRules";
import { METHOD_OPTIONS, PLAN_OPTIONS, getInvoiceNote } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import ChoiceField from "../invoices/ChoiceField";
import InvoicePage from "../invoices/InvoicePage";
import TextField from "../invoices/TextField";
import BoardNote from "../workbench/BoardNote";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

function getPrimary(invoice, draft, check) {
  const isFirst = invoice.status === INVOICE_STATUS.SENT;
  if (!draft) return { key: "start", label: invoice.status === INVOICE_STATUS.PARTIAL ? "Cobrar el resto" : "Registrar otro pago" };
  const label = check.receives || draft.mode !== "credit" ? "Registrar pago" : "Dar crédito";
  return { key: "collect", label: isFirst ? `${label} y autorizar` : label, disabled: Boolean(check.problem), reason: check.problem };
}

export default function CollectInvoicePage({ invoice, menu, busy, onAction, onCollect, onBack }) {
  const canCollect = isInvoiceCollectable(invoice);
  // Null after a payment: the page shows how the invoice was left, and another one starts only when it is asked for.
  const [draft, setDraft] = useState(() => (canCollect ? getPaymentDraft(invoice) : null));
  const [problem, setProblem] = useState("");
  const isFirst = invoice.status === INVOICE_STATUS.SENT;
  const isBlocked = invoice.order?.operational_status === "blocked";
  const written = canCollect ? draft : null;
  const check = written && checkPaymentDraft(invoice, written);
  const reason = isBlocked ? "La orden está bloqueada" : check?.problem || "";

  const change = (patch) => {
    setProblem("");
    setDraft((current) => ({ ...current, ...patch }));
  };
  const collect = async () => {
    const answer = await onCollect({
      mode: written.mode,
      amount: check.receives,
      method: check.needsMethod ? written.method : null,
      reference: check.needsMethod ? written.reference.trim() : "",
      fiscal: written.fiscal.trim(),
    });
    if (answer.problem) setProblem(answer.problem);
    else setDraft(null);
  };

  const primary = canCollect ? getPrimary(invoice, written, check) : null;
  const detail = isFirst ? `Al registrarlo, ${invoice.owner_name || "quien la envió"} recibe el aviso y puede enviar la orden a Producción.` : getInvoiceNote(invoice);
  return (
    <InvoicePage
      invoice={invoice}
      menu={menu}
      onAction={onAction}
      backLabel="Regresar a las facturas"
      onBack={onBack}
      summary={written && { eyebrow: "Total de la factura", title: formatMoney(invoice.total), detail: reason ? `${reason}.` : detail }}
      facts={written && [
        ...(isFirst ? [] : [{ label: "Pagado", value: formatMoney(invoice.paid) }]),
        { label: "Recibes ahora", value: formatMoney(check.receives) },
        { label: written.mode === "credit" ? "Queda a crédito" : "Queda pendiente", value: formatMoney(check.left) },
      ]}
      primary={primary && (isBlocked ? { ...primary, disabled: true, reason } : primary)}
      onPrimary={(action) => (action.key === "start" ? setDraft(getPaymentDraft(invoice)) : void collect())}
      busy={busy}
      clientFacts={[["Vendió", invoice.order?.seller_name], ["La envió", invoice.owner_name]]}
      notice={problem && <BoardNote>{problem}</BoardNote>}
    >
      {written && (
        <OrderPageCard title="Cobro" className="op-wide">
          <div className="iv-two">
            <ChoiceField label="¿Cómo paga?" value={written.mode} options={PLAN_OPTIONS.filter((option) => getCollectModes(invoice).includes(option.value))} disabled={busy} onChange={(mode) => change({ mode })} />
            {check.needsMethod && <ChoiceField label="Forma de pago" value={written.method} options={METHOD_OPTIONS} disabled={busy} onChange={(method) => change({ method })} />}
            {written.mode !== "full" && (
              <TextField label={written.mode === "credit" ? "Paga algo ahora (opcional)" : "Monto recibido"} inputMode="decimal" placeholder="0" value={written.amount} invalid={Boolean(check.problem) && Boolean(written.amount) && !check.needsClient} disabled={busy} onChange={(amount) => change({ amount })} />
            )}
            {check.needsMethod && <TextField label="Referencia (opcional)" placeholder="Número de recibo o de transferencia" maxLength={200} value={written.reference} disabled={busy} onChange={(reference) => change({ reference })} />}
            <TextField label="Comprobante fiscal (opcional)" placeholder="NCF o e-NCF, si lo pide" maxLength={40} value={written.fiscal} disabled={busy} onChange={(fiscal) => change({ fiscal })} />
          </div>
        </OrderPageCard>
      )}
    </InvoicePage>
  );
}
