// One invoice for Control de facturación (ADR 0022): what it charges beside the work and the Voucher of its order, and the code of the
// billing system, which lets Caja collect it. Mount it with the invoice's id as key, inside BoardPage.
// - onReview(code) answers { problem }. The rest: as in InvoicePage.
import { useState } from "react";
import { useTakenReview } from "../../hooks/useTakenReview";
import { describeExpress } from "../../utils/expressRules";
import { isPaymentClaimed } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import { formatMoment } from "../../utils/orderStage";
import BillingCodeField from "../invoices/BillingCodeField";
import InvoicePage from "../invoices/InvoicePage";
import BoardNote from "../workbench/BoardNote";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";

export default function ReviewInvoicePage({ invoice, userId, menu, busy, onAction, onReview, onBack, backLabel, people = null }) {
  const [code, setCode] = useState(invoice.billing_code || "");
  const [problem, setProblem] = useState("");
  useTakenReview(invoice.id);
  const { order } = invoice;
  const isWithOther = Boolean(invoice.reviewing_by_name) && invoice.reviewing_by !== userId;
  const reason = order.operational_status === "blocked" ? "La orden está bloqueada" : code.trim() ? "" : "Falta el código de facturación";

  const review = async (event) => {
    event?.preventDefault();
    if (busy || reason) return;
    setProblem("");
    const answer = await onReview(code.trim());
    if (answer.problem) setProblem(answer.problem);
  };

  return (
    <InvoicePage
      invoice={invoice}
      menu={menu}
      onAction={onAction}
      backLabel={backLabel}
      onBack={onBack}
      summary={{
        eyebrow: "Total de la factura",
        title: formatMoney(invoice.total),
        detail: reason ? `${reason}.` : `${isPaymentClaimed(invoice) ? "El cliente dice que ya pagó. " : ""}Al guardarlo, la factura pasa a Caja con este código.`,
        problem,
      }}
      facts={[{ label: "Enviada", value: formatMoment(invoice.sent_at) }]}
      primary={{ key: "review", label: "Pasar a Caja", busyLabel: "Guardando…", disabled: Boolean(reason), reason }}
      onPrimary={() => void review()}
      busy={busy}
      people={people}
      clientFacts={people ? [] : [["Vendió", order.seller_name], ["La envió", invoice.owner_name]]}
      notice={isWithOther && <BoardNote role="status">{invoice.reviewing_by_name} tiene abierta esta factura. Revisa otra, para no registrarla dos veces.</BoardNote>}
    >
      <OrderPageCard title="Regístrala en tu sistema de facturación" className="op-wide">
        <form className="iv-two" onSubmit={review}>
          <BillingCodeField invoice={invoice} placeholder="El que te da tu sistema de facturación" value={code} disabled={busy} onChange={(value) => { setProblem(""); setCode(value); }} />
        </form>
      </OrderPageCard>
      <OrderWorkCard order={order} readOnly value={order.description || ""} empty={{ title: "Sin descripción" }} message={order.express ? describeExpress(order.express) : ""} />
      <OrderPageCard title="Voucher"><OrderVoucher order={order} /></OrderPageCard>
    </InvoicePage>
  );
}
