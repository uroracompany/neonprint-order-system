// The page of an order of Diseño: what it still needs for Control de caja and, beside it, where each thing is completed. The files
// and the Voucher are saved by themselves, the work with its button; what is half done waits if the person leaves. Mount it with the order's id as key, inside BoardPage;
// the page of Diseño runs the actions.
import { useCallback, useEffect, useRef } from "react";
import { useBeforeUnload } from "react-router-dom";
import { useDesignerFiles } from "../../hooks/useDesignerFiles";
import { useOrderDescription } from "../../hooks/useOrderDescription";
import { useProfileName } from "../../hooks/useProfileName";
import { updateDesignerOrder, uploadVoucher } from "../../services/designerOrdersService";
import { canChangeDesignerFiles } from "../../utils/designerOrderRules";
import { getDesignerPage, presentDesignerOrder } from "../../utils/designerOrderView";
import { canEditDesignerFullOrder } from "../../utils/designerFullOrderEdit";
import { getClosedReason } from "../../utils/orderPresentation";
import { getOrderActionError } from "../../utils/orderStale";
import OrderInvoiceCard from "../invoices/OrderInvoiceCard";
import OrderReviewCard from "../orders/OrderReviewCard";
import OrderRequestsCard from "../requests/OrderRequestsCard";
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
  return id === actorId ? "Tú" : name;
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
  // Its invoice, or null.
  invoice = null,
  fileUpload = "",
  returns,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
  // For another section that works it: a card under the summary, more buttons at the top, whether it keeps its own archive and
  // whether this person also collects the invoice.
  people = null,
  moreActions = [],
  canArchive = true,
  canCollect = false,
  // Whether this person also attends the client, and so writes what they ask for.
  attendsClient = false,
  // Whether they work in Diseño: as in presentDesignerOrder.
  isDesigner = false,
  // For Administración: what it can change at this stage, { work, files, invoice }, and what it changes of the page:
  // { checks, summary, primary, actions, menu }.
  adminRights = null,
  changes = null,
}) {
  const view = presentDesignerOrder(order, { actorId, invoice, fileUpload, isDesigner });
  const { isCompleting, isWaiting } = view.invoicing;
  const canEdit = adminRights ? adminRights.work : canEditDesignerFullOrder(order, actorId) || isCompleting || isWaiting;
  const canChangeFiles = adminRights ? adminRights.files : canChangeDesignerFiles(order, actorId);
  const creator = useCreator(order, actorId);
  const invoiceRef = useRef(null);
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

  // Answers { problem, order }: "" or why it could not be saved, and the order as it is now.
  const save = async (edits, failure, done) => {
    const { error } = await updateDesignerOrder(order, edits, onRefresh, { isAdmin: Boolean(adminRights) });
    // Also after an error: if someone changed the order first, the person sees the new version.
    const current = await onRefresh(order.id);
    // The server may have saved it although its answer never came.
    const isSaved = !error || Object.entries(edits).every(([field, value]) => current?.[field] === value);
    const problem = isSaved ? "" : getOrderActionError(error, failure, "designer-order-page");
    if (problem) warnIfAway(problem);
    else onMessage(done);
    return { problem, order: current || order };
  };
  const work = useOrderDescription({
    order,
    editable: canEdit,
    onSave: (description) => save({ description }, "No se pudo guardar la descripción.", "Cambios guardados"),
  });
  const saveVoucher = async (file, onProgress) => {
    const failure = "No se pudo guardar el voucher.";
    let image;
    try {
      image = await uploadVoucher(order.id, file, onProgress);
    } catch (error) {
      const problem = getOrderActionError(error, failure, "designer-order-voucher");
      warnIfAway(problem);
      return problem;
    }
    return (await save({ preview_image: image }, failure, "Voucher guardado")).problem;
  };

  const hasUnsaved = work.hasChanges || files.hasUnsaved || files.isUploading;
  useBeforeUnload(useCallback((event) => { if (hasUnsaved) event.preventDefault(); }, [hasUnsaved]));

  // The page knows more than the list: what is being written, what could not be saved and a person who no longer works in an area.
  const isSavingFiles = files.isUploading || files.items.some((item) => item.isSaving);
  const gaps = {
    ...view.gaps,
    saving: { description: work.saving, files: isSavingFiles },
    description: work.hasChanges ? !work.text.trim() || Boolean(work.error) : view.gaps.description,
    files: files.team.status === "ready" && files.items.length
      ? { ...view.gaps.files, ready: files.items.filter((item) => !item.missing.length && !(item.isDirty && item.error)).length }
      : view.gaps.files,
  };
  const { checks, summary, facts, primary, actions, menu } = { ...getDesignerPage(view, { actorId, gaps }), ...changes };
  const waits = (files.isBusy || work.saving) && primary && !primary.disabled;
  const mainAction = waits ? { ...primary, disabled: true, reason: `Espera a que ${files.isBusy ? "terminen de guardarse los archivos" : "se guarden los cambios"}` } : primary;
  // An action works on what is saved, so what was written in the work goes first.
  const runAction = async (action, current) => {
    if (action.key === "copy_link" || !work.canSave) {
      onAction(action, current);
      return;
    }
    const latest = await work.save();
    if (!isHereRef.current) return;
    if (latest) onAction(action, latest);
    else goTo("description");
  };

  // Takes the person to a part and leaves the cursor on what it needs.
  const goTo = (key) => {
    // The client is chosen with the rest of the order.
    if (key === "client") {
      onAction({ key: "edit" }, order);
      return;
    }
    const part = { invoice: invoiceRef, description: workRef, voucher: voucherRef, files: filesRef }[key].current;
    part?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    const target = part?.querySelector(".is-missing") || part?.querySelector("textarea, .of-drop__area") || part?.querySelector("button");
    target?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (startAt === "files") filesRef.current?.scrollIntoView?.({ block: "start" });
  }, [startAt]);

  return (
    <OrderPage
      view={view}
      returned={view.returned}
      actions={[...actions, ...moreActions]}
      menu={canArchive ? menu : menu.filter((action) => action.key !== "archive")}
      onAction={runAction}
      onBack={onBack}
      notice={<OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />}
      summary={(
        <OrderSummary
          summary={summary}
          checks={checks}
          onCheck={goTo}
          delivery={view.delivery}
          facts={facts}
          primary={mainAction}
          onPrimary={(action) => runAction(action, order)}
          busy={busy}
        />
      )}
      side={(
        <>
          {people}
          <OrderClientCard
            order={order}
            facts={[
              // The card of the people says it.
              ["La creó", !people && creator],
              // Before Control de caja there is nothing to collect.
              ["Pago", !["sales", "design"].includes(view.stage) && view.payment.longLabel],
            ]}
          />
        </>
      )}
      history={<OrderHistoryCard order={order} returns={returns} />}
    >
      <OrderRequestsCard order={order} canWrite={(attendsClient || isDesigner) && !getClosedReason(order)} hideEmpty={!attendsClient && !isDesigner} />
      {(view.invoicing.invoice || view.invoicing.canWrite) && (
        <OrderInvoiceCard
          canCollect={canCollect}
          partRef={invoiceRef}
          invoice={view.invoicing.invoice}
          canWrite={view.invoicing.canWrite || Boolean(adminRights?.invoice)}
          onOpen={() => void runAction({ key: "invoice" }, order)}
        />
      )}
      <DesignerOrderWork order={order} editable={canEdit} isRecord={adminRights?.work === false} work={work} partRef={workRef} />
      <DesignerOrderVoucher order={order} editable={canEdit} onSave={saveVoucher} partRef={voucherRef} />
      <DesignerOrderFiles
        order={order}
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
