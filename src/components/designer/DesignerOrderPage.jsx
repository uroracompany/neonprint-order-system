// The page of an order of Diseño: what it still needs for Caja and, beside it, where each thing is completed. Everything is
// saved by itself, and what is half done waits if the person leaves. Mount it with the order's id as key, inside BoardPage;
// the page of Diseño runs the actions.
import { useCallback, useEffect, useRef } from "react";
import { useBeforeUnload } from "react-router-dom";
import { useDesignerFiles } from "../../hooks/useDesignerFiles";
import { useKeptState } from "../../hooks/useKeptState";
import { useProfileName } from "../../hooks/useProfileName";
import { updateDesignerOrder, uploadVoucher } from "../../services/designerOrdersService";
import { canChangeDesignerFiles } from "../../utils/designerOrderRules";
import { getDesignerPage, presentDesignerOrder } from "../../utils/designerOrderView";
import { canEditDesignerFullOrder } from "../../utils/designerFullOrderEdit";
import { getOrderActionError } from "../../utils/orderStale";
import OrderReviewCard from "../orders/OrderReviewCard";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderHistoryCard from "../workbench/orderpage/OrderHistoryCard";
import OrderPage from "../workbench/orderpage/OrderPage";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import DesignerOrderFiles from "./DesignerOrderFiles";
import DesignerOrderVoucher from "./DesignerOrderVoucher";
import DesignerOrderWork from "./DesignerOrderWork";

const useCreator = (order, actorId) => {
  const id = order.seller_id || order.created_by;
  const name = useProfileName(id === actorId ? null : id);
  if (id === actorId) return "Tú";
  return name && order.seller_id ? `${name}, de Ventas` : name;
};

export default function DesignerOrderPage({
  order,
  actorId,
  // Part to show first: "files", or none.
  startAt = null,
  onBack,
  onAction,
  // Reads the order again; answers with it, or null.
  onRefresh,
  // Shows a short message: onMessage(text, "error").
  onMessage,
  busy = false,
  handoff = null,
  returns,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
}) {
  const [draft, setDraft] = useKeptState(`${order.id}/description`, null);
  const canEdit = canEditDesignerFullOrder(order, actorId);
  const canChangeFiles = canChangeDesignerFiles(order, actorId);
  const creator = useCreator(order, actorId);
  const workRef = useRef(null);
  const voucherRef = useRef(null);
  const filesRef = useRef(null);

  // What fails is said in its place; if the person is no longer here, in a message.
  const isHereRef = useRef(false);
  useEffect(() => {
    isHereRef.current = true;
    return () => { isHereRef.current = false; };
  }, []);
  const warnIfAway = (problem) => {
    if (problem && !isHereRef.current) onMessage(`${order.client_name}. ${problem}`, "error");
  };

  const files = useDesignerFiles({ order, editable: canChangeFiles, refresh: onRefresh, onUploadFailed: warnIfAway });

  const hasDraft = draft !== null && draft.trim() !== String(order.description || "").trim();
  const hasUnsaved = hasDraft || files.hasUnsaved || files.isUploading;
  useBeforeUnload(useCallback((event) => { if (hasUnsaved) event.preventDefault(); }, [hasUnsaved]));

  const view = presentDesignerOrder(order, { actorId });
  // The page knows more than the list: what is being written, and a person who no longer works in an area.
  const gaps = {
    ...view.gaps,
    description: draft === null ? view.gaps.description : !draft.trim(),
    files: files.team.status === "ready" && files.items.length
      ? { ...view.gaps.files, ready: files.items.filter((item) => !item.missing.length).length }
      : view.gaps.files,
  };
  const { checks, summary, primary, actions, menu } = getDesignerPage(view, { actorId, handoff, gaps });
  const waits = files.isBusy && primary && !primary.disabled;
  const mainAction = waits ? { ...primary, disabled: true, reason: "Espera a que terminen de guardarse los archivos" } : primary;

  // Takes the person to a part and leaves the cursor on what it needs.
  const goTo = (key) => {
    const part = { description: workRef, voucher: voucherRef, files: filesRef }[key].current;
    part?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    const target = part?.querySelector(".is-missing") || part?.querySelector("textarea, .of-drop__area, button");
    target?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (startAt === "files") filesRef.current?.scrollIntoView?.({ block: "start" });
  }, [startAt]);

  // Answers "" or why it could not be saved.
  const save = async (changes, failure) => {
    const { error } = await updateDesignerOrder(order, changes, onRefresh);
    // Also after an error: if someone changed the order first, the person sees the new version.
    await onRefresh(order.id);
    return error ? getOrderActionError(error, failure, "designer-order-page") : "";
  };
  const saveWork = async (description) => {
    const problem = await save({ description }, "No se pudo guardar la descripción.");
    warnIfAway(problem);
    return problem;
  };
  const saveVoucher = async (file, onProgress) => {
    const failure = "No se pudo guardar el voucher.";
    let problem;
    try {
      problem = await save({ preview_image: await uploadVoucher(order.id, file, onProgress) }, failure);
    } catch (error) {
      problem = getOrderActionError(error, failure, "designer-order-voucher");
    }
    warnIfAway(problem);
    if (!problem) onMessage("Voucher guardado");
    return problem;
  };

  return (
    <OrderPage
      view={view}
      returned={view.returned || Boolean(handoff)}
      actions={actions}
      menu={menu}
      onAction={onAction}
      onBack={onBack}
      notice={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      summary={(
        <OrderSummary
          summary={summary}
          checks={checks}
          onCheck={goTo}
          delivery={view.delivery}
          primary={mainAction}
          onPrimary={(action) => onAction(action, order)}
          busy={busy}
        />
      )}
      side={(
        <OrderClientCard
          order={order}
          facts={[
            ["La creó", creator],
            // Before Caja there is nothing to collect.
            ["Pago", !["sales", "design"].includes(view.stage) && view.payment.longLabel],
          ]}
        />
      )}
      history={<OrderHistoryCard orderId={order.id} returns={returns} />}
    >
      <DesignerOrderWork order={order} editable={canEdit} draft={draft} onDraft={setDraft} onSave={saveWork} partRef={workRef} />
      <DesignerOrderVoucher order={order} editable={canEdit} onSave={saveVoucher} partRef={voucherRef} />
      <DesignerOrderFiles
        files={files}
        assignments={order.order_production_assignments}
        editable={canChangeFiles}
        // While the Voucher is missing, what is pasted in the page is for it.
        takesPaste={!canEdit || Boolean(order.preview_image)}
        readiness={gaps.files}
        partRef={filesRef}
      />
    </OrderPage>
  );
}
