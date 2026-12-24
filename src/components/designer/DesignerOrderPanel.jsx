// The open order of Diseño: what it still needs for Caja and, in the same place, where each thing is completed. Mount it
// with the order's id as key. The page runs the actions.
import { useEffect, useRef, useState } from "react";
import { useDesignerFiles } from "../../hooks/useDesignerFiles";
import { useProfileName } from "../../hooks/useProfileName";
import { updateDesignerOrder, uploadVoucher } from "../../services/designerOrdersService";
import { formatPhoneForDisplay } from "../../utils/clients";
import { canChangeDesignerFiles } from "../../utils/designerOrderRules";
import { getDesignerPanel, presentDesignerOrder } from "../../utils/designerOrderView";
import { canEditDesignerFullOrder } from "../../utils/designerFullOrderEdit";
import { getOrderActionError } from "../../utils/orderStale";
import OrderReviewCard from "../orders/OrderReviewCard";
import CopyBadge from "../workbench/CopyBadge";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { DeliveryDate, PaymentPill } from "../workbench/orderboard/OrderStatusParts";
import LeaveQuestion from "../workbench/orderforms/LeaveQuestion";
import OrderPanelFrame from "../workbench/orderpanel/OrderPanelFrame";
import OrderPanelHistory from "../workbench/orderpanel/OrderPanelHistory";
import OrderPanelReferences from "../workbench/orderpanel/OrderPanelReferences";
import DesignerOrderFiles from "./DesignerOrderFiles";
import DesignerOrderVoucher from "./DesignerOrderVoucher";
import DesignerOrderWork from "./DesignerOrderWork";

function Checks({ checks, onPick }) {
  return (
    <div className="sp-checks">
      {checks.map((check) => (
        <button key={check.key} type="button" className={`sp-check${check.done ? " is-done" : ""}`} onClick={() => onPick(check.key)}>
          <i>{check.done && <BoardIcon name="check" size={12} strokeWidth={4} />}</i>
          {check.label}
          <span className="ob-sr-only">{check.done ? " (listo)" : " (falta)"}</span>
        </button>
      ))}
    </div>
  );
}

const useCreator = (order, actorId) => {
  const id = order.seller_id || order.created_by;
  const name = useProfileName(id === actorId ? null : id);
  if (id === actorId) return "Tú";
  return name && order.seller_id ? `${name}, de Ventas` : name;
};

export default function DesignerOrderPanel({
  order,
  actorId,
  // Part to show first: "files", or none.
  startAt = null,
  onClose,
  onAction,
  // Reads the order again; answers with it, or null.
  onRefresh,
  onSaved,
  busy = false,
  handoff = null,
  returns,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
}) {
  const [draft, setDraft] = useState(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const canEdit = canEditDesignerFullOrder(order, actorId);
  const canChangeFiles = canChangeDesignerFiles(order, actorId);
  const files = useDesignerFiles({ order, editable: canChangeFiles, refresh: onRefresh });
  const creator = useCreator(order, actorId);
  const workRef = useRef(null);
  const voucherRef = useRef(null);
  const filesRef = useRef(null);
  const parts = { description: workRef, voucher: voucherRef, files: filesRef };

  const view = presentDesignerOrder(order, { actorId });
  // The panel knows more than the list: a person who no longer works in an area does not count.
  const gaps = files.team.status === "ready" && files.items.length
    ? { ...view.gaps, files: { ...view.gaps.files, ready: files.items.filter((item) => !item.missing.length).length } }
    : view.gaps;
  const { checks, nextStep, primary, quick, menu } = getDesignerPanel(view, { actorId, handoff, gaps });
  const waits = files.isBusy && primary && !primary.disabled;
  const mainAction = waits ? { ...primary, disabled: true, reason: "Espera a que terminen de guardarse los archivos" } : primary;

  // Takes the person to a part and leaves the cursor on what it needs.
  const goTo = (key) => {
    const part = parts[key].current;
    part?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    const target = part?.querySelector(".is-missing") || part?.querySelector("textarea, .of-drop, button");
    target?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (startAt !== "files") return undefined;
    // After the window has taken the focus.
    const frame = window.requestAnimationFrame(() => filesRef.current?.scrollIntoView?.({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [startAt]);

  const save = async (changes, done, failure) => {
    const { error } = await updateDesignerOrder(order, changes, onRefresh);
    // Also after an error: if someone changed the order first, the person sees the new version.
    await onRefresh(order.id);
    if (error) return getOrderActionError(error, failure, "designer-order-panel");
    onSaved(done);
    return "";
  };
  const saveWork = (description) => save({ description }, "Descripción guardada", "No se pudo guardar la descripción.");
  const saveVoucher = async (file, onProgress) => {
    const failure = "No se pudo guardar el voucher.";
    try {
      return await save({ preview_image: await uploadVoucher(order.id, file, onProgress) }, "Voucher guardado", failure);
    } catch (error) {
      return getOrderActionError(error, failure, "designer-order-voucher");
    }
  };

  const hasDraft = draft !== null && draft.trim() !== String(order.description || "").trim();
  const close = () => {
    if (hasDraft || files.hasUnsaved || files.isUploading) setIsLeaving(true);
    else onClose();
  };
  const stays = isLeaving && (hasDraft || files.hasUnsaved || files.isUploading);

  const phone = formatPhoneForDisplay(order.client_contact);
  const facts = [
    ["Entrega", <DeliveryDate key="delivery" delivery={view.delivery} />],
    // Before Caja there is nothing to collect.
    ["Pago", !["sales", "design"].includes(view.stage) && <PaymentPill key="payment" tone={view.payment.tone}>{view.payment.label}</PaymentPill>],
    ["Teléfono", phone && <CopyBadge key="phone" value={phone} label="el teléfono" />],
    ["La creó", creator],
  ];

  return (
    <OrderPanelFrame
      view={view}
      returned={view.returned || Boolean(handoff)}
      menu={menu}
      quick={quick}
      primary={mainAction}
      onAction={onAction}
      nextStep={nextStep}
      nextStepExtra={checks.some((check) => !check.done) && <Checks checks={checks} onPick={goTo} />}
      review={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      facts={facts}
      footer={stays && (
        <LeaveQuestion
          question={hasDraft || files.hasUnsaved
            ? "Hay cambios sin guardar. ¿Salir de todos modos?"
            : "Hay archivos subiendo. Si sales siguen subiendo, pero no verás si alguno falla."}
          stayLabel="Seguir aquí"
          onLeave={onClose}
          onStay={() => setIsLeaving(false)}
        />
      )}
      busy={busy}
      onClose={close}
    >
      <DesignerOrderWork order={order} editable={canEdit} draft={draft} onDraft={setDraft} onSave={saveWork} partRef={workRef} />
      <DesignerOrderVoucher order={order} editable={canEdit} onSave={saveVoucher} partRef={voucherRef} />
      <DesignerOrderFiles
        files={files}
        assignments={order.order_production_assignments}
        editable={canChangeFiles}
        pasteAnywhere={!canEdit || Boolean(order.preview_image)}
        partRef={filesRef}
      />
      <div className="sp-list">
        <OrderPanelReferences order={order} />
        <OrderPanelHistory orderId={order.id} returns={returns} />
      </div>
    </OrderPanelFrame>
  );
}
