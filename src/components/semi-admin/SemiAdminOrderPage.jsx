// The page of an order of a Semi-Administrador: who has it, what it needs and what each stage works with. The ones they have in
// Diseño open the page of that section (DesignerOrderPage). Mount it with the order's id as key, inside BoardPage; the page of
// the section runs the actions.
// - context: what presentSemiAdminOrder needs to know.
import { useMemo } from "react";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { getHandoverFiles } from "../../utils/deliveryOrderView";
import { getClosedReason } from "../../utils/orderPresentation";
import { getRulingInvoice } from "../../utils/invoiceRules";
import { getHolders, getSemiAdminPage, presentSemiAdminOrder } from "../../utils/semiAdminOrderView";
import HandoverGallery from "../delivery/HandoverFiles";
import OrderInvoiceCard from "../invoices/OrderInvoiceCard";
import OrderReviewCard from "../orders/OrderReviewCard";
import OrderRequestsCard from "../requests/OrderRequestsCard";
import OrderFilesCard from "../orders/OrderFilesCard";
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
  busy = false,
  returns,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
}) {
  const ruling = getRulingInvoice(context.invoice);
  const view = presentSemiAdminOrder(order, context);
  const { step } = view;
  const { summary, facts, primary, actions } = getSemiAdminPage(view, context);
  const isHandedOver = step === "delivery" || step === "done";
  const files = useMemo(() => (isHandedOver ? getHandoverFiles(order) : []), [isHandedOver, order]);
  const thumbnails = useProductionThumbnails(useMemo(() => files.map(({ file }) => file.order_file_id).filter(Boolean), [files]));
  const missing = ["sales", "design"].includes(step) ? DESIGN_BRINGS : MISSING;
  const run = (action) => onAction(action, order);
  const payment = ruling && <OrderInvoiceCard key="invoice" invoice={ruling} onOpen={() => run({ key: "invoice" })} />;
  // Three cards leave a hole, so the work takes the second row.
  const work = <OrderWorkCard key="work" order={order} readOnly wide={!isHandedOver && Boolean(payment)} value={order.description || ""} empty={missing.work} />;
  const voucher = <OrderPageCard key="voucher" title="Voucher" className="op-vou"><OrderVoucher order={order} empty={missing.voucher} /></OrderPageCard>;

  return (
    <OrderPage
      view={view}
      actions={actions}
      onAction={onAction}
      onBack={onBack}
      notice={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      summary={(
        <OrderSummary
          summary={summary}
          delivery={view.delivery}
          facts={facts}
          primary={primary}
          onPrimary={run}
          busy={busy}
        />
      )}
      side={(
        <>
          <HoldersCard holders={getHolders(order, context)} myName={myName} busy={busy} onAction={run} />
          <OrderClientCard order={order} facts={[["Pago", !ruling && !["sales", "design"].includes(step) && view.payment.longLabel]]} />
        </>
      )}
      history={<OrderHistoryCard order={order} returns={returns} />}
    >
      <OrderRequestsCard order={order} canWrite={!getClosedReason(order, order.is_archived || order.is_archived_admin)} />
      {isHandedOver && <HandoverGallery files={files} thumbnails={thumbnails} />}
      {isHandedOver ? [work, payment] : payment ? [payment, voucher, work] : [work, voucher]}
      {!isHandedOver && <OrderFilesCard order={order} withAllFiles empty={missing.files} onRetry={onRetry} />}
    </OrderPage>
  );
}
