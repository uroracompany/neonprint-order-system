// The page of an order of Sales and Semi-Administrador: the same one of Diseño, to read and to take the order to its next
// step. Mount it with the order's id as key, inside BoardPage; the page of the section runs the actions.
import { useProfileName } from "../../hooks/useProfileName";
import { isExternalDesign } from "../../utils/orderPresentation";
import { getSellerPage, presentSellerOrder } from "../../utils/sellerOrderView";
import OrderReviewCard from "../orders/OrderReviewCard";
import { PaymentPill } from "../workbench/orderboard/OrderStatusParts";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderHistoryCard from "../workbench/orderpage/OrderHistoryCard";
import OrderPage from "../workbench/orderpage/OrderPage";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";
import SellerOrderFiles from "./SellerOrderFiles";
import "./SemiAdminTools.css";

export default function SellerOrderPage({
  order,
  // The files are still on their way.
  loading = false,
  actor,
  operationalActions,
  onBack,
  onAction,
  // Reads the order again.
  onRetry,
  busy = false,
  handoff = null,
  returns,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
  // Extra tools of a Semi-Administrador.
  management = null,
}) {
  const designerName = useProfileName(order.designer_id, order.designer_profile?.name);
  const view = presentSellerOrder(designerName ? { ...order, designer_profile: { name: designerName } } : order, { actor, operationalActions });
  const { summary, primary, actions, menu } = getSellerPage(view, { handoff, isSemiAdmin: actor.isSemiAdmin });
  const { payment } = view;
  // Diseño completes it; an order whose client brought the design never goes there.
  const isForDesign = !isExternalDesign(order) && ["sales", "design"].includes(view.stage);

  return (
    <OrderPage
      view={view}
      returned={view.returned || Boolean(handoff)}
      actions={actions}
      menu={menu}
      onAction={(action) => onAction(action, order)}
      onBack={onBack}
      notice={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      summary={(
        <OrderSummary
          summary={summary}
          delivery={view.delivery}
          primary={primary}
          onPrimary={(action) => onAction(action, order)}
          busy={busy}
        />
      )}
      side={(
        <OrderClientCard
          order={order}
          // A Semi-Administrador has them among the files, to download them.
          hasReferences={!actor.isSemiAdmin}
          facts={[
            ["Pago", <PaymentPill key="payment" tone={payment.tone}>{payment.label}</PaymentPill>],
            ["Diseñador", order.designer_id && (designerName || "Asignado")],
            ["Factura", order.invoice_number && <PaymentPill key="invoice" tone="partial">{order.invoice_number}</PaymentPill>],
          ]}
        />
      )}
      history={<OrderHistoryCard order={order} returns={returns} />}
    >
      <OrderWorkCard
        order={order}
        readOnly
        value={order.description || ""}
        placeholder={order.description === undefined && loading ? "Cargando el trabajo…" : "Todavía sin descripción"}
        message={isExternalDesign(order) ? "" : "La descripción la escribe Diseño"}
      />
      <OrderPageCard title="Voucher">
        <OrderVoucher order={order} empty={isForDesign ? "Diseño todavía no lo ha subido" : undefined} />
      </OrderPageCard>
      <SellerOrderFiles
        order={order}
        loading={loading}
        withAllFiles={actor.isSemiAdmin}
        empty={isForDesign ? "Diseño todavía no ha subido archivos." : "Sin archivos."}
        onRetry={onRetry}
      />
      {management && !loading && (
        <OrderPageCard title="Gestión" className="op-wide">
          <div className="sa-op-management">{management}</div>
        </OrderPageCard>
      )}
    </OrderPage>
  );
}
