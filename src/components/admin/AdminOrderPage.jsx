// The page of an order in Administración: who has it, all that can be done with it and its work. Mount it with the order's id as
// key, inside BoardPage; the page of the section runs the actions.
// - view: presentAdminOrder. invoice: the one of the order, or null. catalog: readOrderCatalog, or null while it loads.
import { useMemo } from "react";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { getAdminActions, getCatalogItems } from "../../utils/adminOrderActions";
import { describePayment, getAdminHolders, getAdminSummary } from "../../utils/adminOrderView";
import { getHandoverFiles } from "../../utils/deliveryOrderView";
import { getHandoverFacts } from "../../utils/handover";
import { getRulingInvoice } from "../../utils/invoiceRules";
import { getLinkReason } from "../../utils/orderPresentation";
import HandoverGallery from "../delivery/HandoverFiles";
import OrderInvoiceCard from "../invoices/OrderInvoiceCard";
import SellerOrderFiles from "../seller/SellerOrderFiles";
import HoldersCard from "../semi-admin/HoldersCard";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderHistoryCard from "../workbench/orderpage/OrderHistoryCard";
import OrderPage from "../workbench/orderpage/OrderPage";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";
import "../invoices/invoices.css";
import "./Admin.css";

function ManageCard({ actions, failed, busy, onRetry, onAction }) {
  return (
    <OrderPageCard title="Administrar">
      {failed && <BoardNote action={{ label: "Reintentar", onClick: onRetry }}>No se pudo leer lo que puedes hacer con esta orden.</BoardNote>}
      {!failed && !actions.length && <p className="bw-muted" role="status">Cargando…</p>}
      <ul className="ad-actions">
        {actions.map((action) => (
          <li key={action.key}>
            <button type="button" className={action.danger ? "is-danger" : undefined} disabled={busy || action.disabled} onClick={() => onAction(action)}>
              <i><BoardIcon name={action.icon} /></i>
              <span><b>{action.label}</b><small>{action.hint}</small></span>
              <BoardIcon name="next" size={16} strokeWidth={2.6} />
            </button>
          </li>
        ))}
      </ul>
    </OrderPageCard>
  );
}

export default function AdminOrderPage({ view, names, invoice, catalog, catalogFailed, busy, onRetry, onBack, onAction }) {
  const { order, step } = view;
  const isHandedOver = step === "delivery" || step === "done";
  const files = useMemo(() => (isHandedOver ? getHandoverFiles(order) : []), [isHandedOver, order]);
  const thumbnails = useProductionThumbnails(useMemo(() => files.map(({ file }) => file.order_file_id).filter(Boolean), [files]));
  const changes = useMemo(() => new Set(getCatalogItems(catalog).filter((item) => item.available).map((item) => item.key)), [catalog]);
  const run = (action) => onAction(action, order);
  const linkProblem = getLinkReason(order);

  return (
    <OrderPage
      view={view}
      actions={[{ key: "copy_link", label: "Copiar enlace", icon: "link", disabled: Boolean(linkProblem), reason: linkProblem }]}
      onAction={onAction}
      onBack={onBack}
      summary={<OrderSummary summary={getAdminSummary(view)} delivery={view.delivery} facts={step === "done" ? getHandoverFacts(order, { names }) : undefined} />}
      side={(
        <>
          <ManageCard actions={getAdminActions(view, { catalog, invoice })} failed={catalogFailed} busy={busy} onRetry={onRetry} onAction={run} />
          {step && <HoldersCard holders={getAdminHolders(view, names, changes)} busy={busy} onAction={run} />}
          <OrderClientCard order={order} />
        </>
      )}
      history={<OrderHistoryCard order={order} />}
    >
      {isHandedOver && <HandoverGallery files={files} thumbnails={thumbnails} />}
      {getRulingInvoice(invoice)
        ? <OrderInvoiceCard invoice={invoice} onOpen={() => onAction({ key: "invoice" }, order)} />
        : (
          <OrderPageCard title="Cobro" className="iv-card">
            <dl className="iv-facts">
              <div><dt>Pago</dt><dd>{describePayment(view)}</dd></div>
              <div><dt>Código de facturación</dt><dd>{order.invoice_number || "Sin registrar"}</dd></div>
            </dl>
          </OrderPageCard>
        )}
      {!isHandedOver && <OrderPageCard title="Voucher" className="op-vou"><OrderVoucher order={order} empty={{ title: "Sin voucher" }} /></OrderPageCard>}
      <OrderWorkCard order={order} readOnly wide={!isHandedOver} value={order.description || ""} empty={{ title: "Sin descripción" }} />
      {!isHandedOver && <SellerOrderFiles order={order} withAllFiles empty={{ title: "Sin archivos" }} onRetry={onRetry} />}
    </OrderPage>
  );
}
