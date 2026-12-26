// The page of an order of Caja: its payment, the Voucher, the work and the client, and beside them what it needs to go to
// Producción. The files and the history belong to the other sections. Mount it with the order's id as key, inside
// BoardPage; the page of Caja runs the actions.
import { useCallback, useRef } from "react";
import { useBeforeUnload } from "react-router-dom";
import { usePaymentForm } from "../../hooks/usePaymentForm";
import { getSellerId } from "../../utils/quoteOrderRules";
import { getQuotePage, presentQuoteOrder } from "../../utils/quoteOrderView";
import OrderReviewCard from "../orders/OrderReviewCard";
import BoardNote from "../workbench/BoardNote";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderPage from "../workbench/orderpage/OrderPage";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";
import PaymentCard from "./PaymentCard";

export default function QuoteOrderPage({
  order,
  actorId,
  // { [profileId]: name }
  names,
  onBack,
  onAction,
  // Saves the payment: usePaymentForm says what it answers.
  onSavePayment,
  busy = false,
  // A return that came back corrected: { recipient_name, response_note }, until Caja says it saw it.
  answered = null,
  onAcknowledgeReturn,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
  // For Administración: a card under the summary. It has its own archive.
  people = null,
}) {
  const paymentRef = useRef(null);
  const form = usePaymentForm({ order, onSave: onSavePayment });
  const { hasDraft } = form;
  useBeforeUnload(useCallback((event) => { if (hasDraft) event.preventDefault(); }, [hasDraft]));

  const view = presentQuoteOrder(order, { actorId });
  const { summary, checks, primary, actions, menu } = getQuotePage(view, { hasUnsaved: hasDraft });
  const seller = names[getSellerId(order)];
  // The code when it can be written, and if not the state of the payment.
  const goToPayment = (key) => {
    const card = paymentRef.current;
    card.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    const input = card.querySelector("input");
    (key === "invoice" && input ? input : card.querySelector("button"))?.focus({ preventScroll: true });
  };

  return (
    <OrderPage
      view={view}
      layout="rows"
      actions={actions}
      menu={people ? menu.filter((action) => action.key !== "archive") : menu}
      onAction={onAction}
      onBack={onBack}
      notice={(
        <>
          {answered && (
            <BoardNote tone="quote" role="status" action={{ label: "Entendido", onClick: () => onAcknowledgeReturn(answered), disabled: busy }}>
              <b>{answered.recipient_name || "Diseño"} la corrigió.</b> {answered.response_note}
            </BoardNote>
          )}
          <OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />
        </>
      )}
      summary={(
        <OrderSummary
          summary={summary}
          checks={checks}
          onCheck={goToPayment}
          delivery={view.delivery}
          primary={primary}
          onPrimary={(action) => onAction(action, order)}
          busy={busy}
        />
      )}
      side={(
        <>
          {people}
          <OrderClientCard
            order={order}
            hasReferences={false}
            facts={people ? [] : [
              [order.seller_id ? "Vendió" : "La creó", seller && order.seller_id ? `${seller}, de Ventas` : seller],
              ["Diseñó", order.designer_id !== order.created_by || order.seller_id ? names[order.designer_id] : ""],
            ]}
          />
        </>
      )}
    >
      <PaymentCard
        order={order}
        form={form}
        partRef={paymentRef}
        onChooseClient={() => onAction({ key: "link_client" }, order)}
      />
      <OrderPageCard title="Voucher" className="op-vou">
        <OrderVoucher order={order} empty={{ title: "Sin voucher", hint: "Lo sube quien preparó la orden." }} />
      </OrderPageCard>
      <OrderWorkCard order={order} readOnly value={order.description || ""} empty={{ title: "Sin descripción", hint: "La escribe quien preparó la orden." }} />
    </OrderPage>
  );
}
