// The page of an order without an invoice, from before them: its payment, the Voucher, the work and the client. Mount it with the
// order's id as key, inside BoardPage; the page of Control de caja, or Administración, runs the actions.
import { getSellerId } from "../../utils/quoteOrderRules";
import { getQuotePage, presentQuoteOrder } from "../../utils/quoteOrderView";
import OrderReviewCard from "../orders/OrderReviewCard";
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
  // onSavePayment(order, status)
  onSavePayment,
  busy = false,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
  // For Administración: a card under the summary. It has its own archive.
  people = null,
}) {
  const view = presentQuoteOrder(order, { actorId });
  const { summary, primary, actions, menu } = getQuotePage(view);
  return (
    <OrderPage
      view={view}
      layout="rows"
      actions={actions}
      menu={people ? menu.filter((action) => action.key !== "archive") : menu}
      onAction={onAction}
      onBack={onBack}
      notice={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      summary={<OrderSummary summary={summary} delivery={view.delivery} primary={primary} onPrimary={(action) => onAction(action, order)} busy={busy} />}
      side={(
        <>
          {people}
          <OrderClientCard
            order={order}
            hasReferences={false}
            facts={people ? [] : [
              [order.seller_id ? "Vendió" : "La creó", names[getSellerId(order)]],
              ["Diseñó", order.designer_id !== order.created_by || order.seller_id ? names[order.designer_id] : ""],
            ]}
          />
        </>
      )}
    >
      <PaymentCard key={order.payment_status} order={order} busy={busy} onSave={(status) => onSavePayment(order, status)} onChooseClient={() => onAction({ key: "link_client" }, order)} />
      <OrderPageCard title="Voucher" className="op-vou">
        <OrderVoucher order={order} empty={{ title: "Sin voucher" }} />
      </OrderPageCard>
      <OrderWorkCard order={order} readOnly value={order.description || ""} empty={{ title: "Sin descripción" }} />
    </OrderPage>
  );
}
