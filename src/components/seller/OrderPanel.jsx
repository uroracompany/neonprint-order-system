// The open order of Sales and Semi-Administrador, attached to the right edge: where it is, what it needs now and its
// data. The buttons never leave the bottom; the notice repeats the main one when it asks for it. Mount it to open it; the
// page runs the actions.
import { useEffect, useState } from "react";
import { getProfileName } from "../../services/profilesService";
import { formatPhoneForDisplay } from "../../utils/clients";
import { getSellerNextStep, presentSellerOrder } from "../../utils/sellerOrderView";
import OrderReviewCard from "../orders/OrderReviewCard";
import BoardWindow from "../workbench/BoardWindow";
import CopyBadge from "../workbench/CopyBadge";
import { OrderMenu, PrimaryAction, QuickActions } from "../workbench/orderboard/OrderActions";
import { DeliveryDate, PaymentPill } from "../workbench/orderboard/OrderStatusParts";
import OrderTracker from "../workbench/orderboard/OrderTracker";
import DesignerPicker from "./DesignerPicker";
import OrderPanelFiles, { OrderPanelWork } from "./OrderPanelFiles";
import OrderPanelHistory from "./OrderPanelHistory";
import OrderPanelSection from "./OrderPanelSection";
import "./SellerWindows.css";
import "./OrderPanel.css";

// The list brings the name with the order; other answers only bring the id.
function useDesignerName(order) {
  const [loaded, setLoaded] = useState({ id: null, name: "" });
  const known = order.designer_profile?.name;
  const id = order.designer_id;
  useEffect(() => {
    if (known) setLoaded({ id, name: known });
    if (!id || known || loaded.id === id) return undefined;
    let active = true;
    getProfileName(id).then(({ data }) => {
      if (active) setLoaded({ id, name: data?.name || "" });
    }, () => {});
    return () => { active = false; };
  }, [id, known, loaded.id]);
  return known || (loaded.id === id ? loaded.name : "");
}

export default function OrderPanel({
  order,
  // The work and the files are still on their way.
  loading = false,
  actor,
  operationalActions,
  onClose,
  onAction,
  // Resolves to true when the order was sent.
  onSendToDesigner,
  sending = false,
  busy = false,
  handoff = null,
  returns,
  onReturnToCashier,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
  // Extra tools of a Semi-Administrador.
  management = null,
}) {
  const [isChoosing, setIsChoosing] = useState(false);
  const designerName = useDesignerName(order);
  const view = presentSellerOrder(designerName ? { ...order, designer_profile: { name: designerName } } : order, { actor, operationalActions });
  const nextStep = getSellerNextStep(view, { handoff, isSemiAdmin: actor.isSemiAdmin });
  const { delivery, payment } = view;

  const whatsApp = view.menu.find((action) => action.key === "whatsapp");
  const quick = [
    ...view.quick,
    { key: "whatsapp", label: "WhatsApp", description: "Escribir por WhatsApp", icon: "whatsapp", href: whatsApp?.href, disabled: !whatsApp, reason: whatsApp ? "" : "El cliente no tiene un teléfono válido" },
  ];
  const menu = view.menu.filter((action) => !["view", "whatsapp"].includes(action.key));

  let primary = view.primary.disabled ? null : view.primary;
  if (handoff) primary = { key: "return_to_cashier", label: "Regresar a Caja" };
  const runPrimary = (action) => {
    if (action.key === "return_to_cashier") onReturnToCashier(handoff);
    else if (action.key === "send_to_designer") setIsChoosing(true);
    else onAction(action, order);
  };
  const canChoose = isChoosing && primary?.key === "send_to_designer";

  const phone = formatPhoneForDisplay(order.client_contact);
  const facts = [
    ["Entrega", <DeliveryDate key="delivery" delivery={delivery} />],
    ["Pago", <PaymentPill key="payment" tone={payment.tone}>{payment.label}</PaymentPill>],
    ["Teléfono", phone && <CopyBadge key="phone" value={phone} label="el teléfono" />],
    ["Diseñador", order.designer_id && (designerName || "Asignado")],
    ["Factura", order.invoice_number && <PaymentPill key="invoice" tone="partial">{order.invoice_number}</PaymentPill>],
  ].filter(([, value]) => value);

  return (
    <BoardWindow
      side
      stage={view.stage}
      title={view.client}
      eyebrow={(
        <>
          <span className="ob-code">Orden {view.code}</span>{view.createdLabel && ` · ${view.createdLabel}`}
          {view.urgent && <span className="ob-urgent">911</span>}
        </>
      )}
      headerActions={menu.length > 0 && <OrderMenu items={menu} order={order} code={view.code} onAction={onAction} />}
      top={<OrderTracker order={order} returned={view.returned || Boolean(handoff)} />}
      busy={busy || sending}
      onClose={onClose}
      footer={canChoose ? (
        <DesignerPicker
          order={order}
          actor={actor}
          onBack={() => setIsChoosing(false)}
          onSend={async (designer) => {
            if (await onSendToDesigner(designer)) setIsChoosing(false);
          }}
          sending={sending}
        />
      ) : (
        <div className="sp-actions">
          <QuickActions actions={quick} order={order} code={view.code} onAction={onAction} />
          {primary && <PrimaryAction action={primary} order={order} onAction={runPrimary} busy={busy} />}
        </div>
      )}
    >
      <div className="sp-next" data-tone={nextStep.tone}>
        <div>
          <b>{nextStep.title}</b>
          {nextStep.detail && <p>{nextStep.detail}</p>}
        </div>
        {nextStep.asks && primary && !canChoose && <PrimaryAction action={primary} order={order} onAction={runPrimary} busy={busy} />}
      </div>
      <OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />
      <dl className="sp-facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <OrderPanelWork order={order} loading={loading} />
      <div className="sp-list">
        {!loading && <OrderPanelFiles order={order} withAllFiles={actor.isSemiAdmin} />}
        {management && !loading && (
          <OrderPanelSection title="Gestión" summary="Responsables, archivos, pagos y envíos">
            <div className="sa-op-management">{management}</div>
          </OrderPanelSection>
        )}
        <OrderPanelHistory orderId={order.id} returns={returns} />
      </div>
    </BoardWindow>
  );
}
