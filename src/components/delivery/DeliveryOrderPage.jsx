// The page of an order of Entrega: what is handed over, the work and the Voucher, and beside them what is missing or who took it.
// Mount it with the order's id as key, inside BoardPage; the page of Entrega runs the actions.
import { useMemo } from "react";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { getDeliveryPage, presentDeliveryOrder } from "../../utils/deliveryOrderView";
import OrderReviewCard from "../orders/OrderReviewCard";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderPage from "../workbench/orderpage/OrderPage";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";
import HandoverGallery from "./HandoverFiles";

export default function DeliveryOrderPage({
  order,
  // { files: [{ name, reason }] }, while Producción makes something again.
  correction = null,
  // { code, balance }: what its invoice still owes.
  debt = null,
  // { [profileId]: name }
  names,
  onAction,
  onBack,
  busy = false,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
  // For Administración: a card under the summary. It has the right to undo any delivery, and nothing to acknowledge.
  people = null,
}) {
  const view = presentDeliveryOrder(order, { correction, debt });
  const { summary, checks, facts, primary, actions } = getDeliveryPage(view, names, { isAdmin: Boolean(people) });
  const files = order.order_production_files;
  const thumbnails = useProductionThumbnails(useMemo(() => (files || []).map((file) => file.order_file_id).filter(Boolean), [files]));

  return (
    <OrderPage
      view={view}
      actions={actions}
      onAction={onAction}
      onBack={onBack}
      notice={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      summary={<OrderSummary summary={summary} checks={checks} facts={facts} primary={primary} onPrimary={(action) => onAction(action, order)} busy={busy} />}
      side={(
        <>
          {people}
          <OrderClientCard
            order={order}
            hasReferences={false}
            facts={people ? [] : [["Vendió", names[order.seller_id || order.created_by]], ["Diseñó", names[order.designer_id]]]}
          />
        </>
      )}
    >
      <HandoverGallery files={view.files} thumbnails={thumbnails} />
      <OrderWorkCard order={order} readOnly value={order.description || ""} empty={{ title: "Sin descripción", hint: "La escribe quien preparó la orden." }} />
      <OrderPageCard title="Voucher" className="op-vou">
        <OrderVoucher order={order} empty={{ title: "Sin voucher", hint: "Lo sube quien preparó la orden." }} />
      </OrderPageCard>
    </OrderPage>
  );
}
