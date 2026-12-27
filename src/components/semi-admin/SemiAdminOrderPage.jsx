// The page of an order of a Semi-Administrador: who has it, what it needs and what each stage works with. The ones they have in
// Diseño open the page of that section (DesignerOrderPage). Mount it with the order's id as key, inside BoardPage; the page of
// the section runs the actions.
// - context: what presentSemiAdminOrder needs to know. onSavePayment: usePaymentForm says what it answers.
import { useCallback, useMemo, useRef } from "react";
import { useBeforeUnload } from "react-router-dom";
import { usePaymentForm } from "../../hooks/usePaymentForm";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { getHandoverFiles } from "../../utils/deliveryOrderView";
import { getClosedReason } from "../../utils/orderPresentation";
import { canCollectInvoice, canCollectOrder } from "../../utils/semiAdminOrderRules";
import { getHolders, getSemiAdminPage, presentSemiAdminOrder } from "../../utils/semiAdminOrderView";
import HandoverGallery from "../delivery/HandoverFiles";
import OrderInvoiceCard from "../invoices/OrderInvoiceCard";
import OrderReviewCard from "../orders/OrderReviewCard";
import PaymentCard from "../quote/PaymentCard";
import OrderRequestsCard from "../requests/OrderRequestsCard";
import SellerOrderFiles from "../seller/SellerOrderFiles";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderHistoryCard from "../workbench/orderpage/OrderHistoryCard";
import OrderPage from "../workbench/orderpage/OrderPage";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";
import HoldersCard from "./HoldersCard";

const DESIGN_BRINGS = {
  work: { title: "Sin descripción todavía", hint: "La escribe Diseño" },
  voucher: { title: "Sin voucher todavía", hint: "Lo sube Diseño" },
  files: { title: "Sin archivos todavía", hint: "Los agrega quien diseñe la orden" },
};
const MISSING = { work: { title: "Sin descripción" }, voucher: { title: "Sin voucher" }, files: { title: "Sin archivos" } };

export default function SemiAdminOrderPage({
  order,
  context,
  myName,
  onBack,
  onAction,
  onRetry,
  onSavePayment,
  busy = false,
  returns,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
}) {
  const { actorId, invoice } = context;
  const paymentRef = useRef(null);
  const form = usePaymentForm({ order, onSave: onSavePayment, canWrite: canCollectOrder(order, invoice, actorId), isSemiAdmin: true });
  const { hasDraft } = form;
  useBeforeUnload(useCallback((event) => { if (hasDraft) event.preventDefault(); }, [hasDraft]));

  const view = presentSemiAdminOrder(order, context);
  const { step } = view;
  const { summary, checks, facts, primary, actions, menu } = getSemiAdminPage(view, context, { hasUnsaved: hasDraft });
  const isHandedOver = step === "delivery" || step === "done";
  const files = useMemo(() => (isHandedOver ? getHandoverFiles(order) : []), [isHandedOver, order]);
  const thumbnails = useProductionThumbnails(useMemo(() => files.map(({ file }) => file.order_file_id).filter(Boolean), [files]));
  const missing = ["sales", "design"].includes(step) ? DESIGN_BRINGS : MISSING;
  // Before Caja there is nothing to collect; while it is being made, only if they collect the rest.
  const hasPayment = step === "quote" || isHandedOver || (step === "production" && Boolean(form.mode));

  // The code when it can be written, and if not the state of the payment.
  const goToPayment = (key) => {
    const card = paymentRef.current;
    card.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    const input = card.querySelector("input");
    (key === "invoice" && input ? input : card.querySelector("button"))?.focus({ preventScroll: true });
  };
  const run = (action) => (action.key === "pay" ? goToPayment() : onAction(action, order));

  const payment = invoice && !["draft", "void"].includes(invoice.status)
    ? <OrderInvoiceCard key="invoice" invoice={invoice} canCollect={canCollectInvoice(order, invoice, actorId)} onOpen={() => onAction({ key: "invoice" }, order)} />
    : hasPayment && <PaymentCard key="payment" order={order} form={form} partRef={paymentRef} />;
  // Three cards leave a hole, so the work takes the second row.
  const work = <OrderWorkCard key="work" order={order} readOnly wide={!isHandedOver && Boolean(payment)} value={order.description || ""} empty={missing.work} />;
  const voucher = <OrderPageCard key="voucher" title="Voucher" className="op-vou"><OrderVoucher order={order} empty={missing.voucher} /></OrderPageCard>;

  return (
    <OrderPage
      view={view}
      actions={actions}
      menu={menu}
      onAction={onAction}
      onBack={onBack}
      notice={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      summary={(
        <OrderSummary
          summary={summary}
          checks={checks}
          onCheck={goToPayment}
          delivery={view.delivery}
          facts={facts}
          primary={primary}
          onPrimary={run}
          busy={busy}
        />
      )}
      side={(
        <>
          <HoldersCard holders={getHolders(order, context)} myName={myName} busy={busy} onAction={(action) => onAction(action, order)} />
          <OrderClientCard order={order} />
        </>
      )}
      history={<OrderHistoryCard order={order} returns={returns} />}
    >
      <OrderRequestsCard order={order} canWrite={!getClosedReason(order, order.is_archived || order.is_archived_admin)} />
      {isHandedOver && <HandoverGallery files={files} thumbnails={thumbnails} />}
      {isHandedOver ? [work, payment] : payment ? [payment, voucher, work] : [work, voucher]}
      {!isHandedOver && <SellerOrderFiles order={order} withAllFiles empty={missing.files} onRetry={onRetry} />}
    </OrderPage>
  );
}
