// The page of one file of Producción: its picture, the work, the Voucher and what else the order has, and beside them the step
// it is in. Mount it with the file's id as key, inside BoardPage; the page of Producción runs the actions.
import { useState } from "react";
import useProductionOrderFiles from "../../hooks/useProductionOrderFiles";
import { getPrintType } from "../../utils/constants";
import { shortenFileName } from "../../utils/fileValidation";
import { getStoppedSummary } from "../../utils/orderPresentation";
import { LANES, STEP, canStopWork, describeWorkPlace, getFileName, getFileStep, getStepAction, getStepLabel } from "../../utils/productionWork";
import DesignerAssetReviewDrawer from "../designer/DesignerAssetReviewDrawer";
import OrderFileThumbnail from "../orders/OrderFileThumbnail";
import OrderReviewCard from "../orders/OrderReviewCard";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";
import WorkPage from "../workbench/orderpage/WorkPage";
import { WorkTag } from "./WorkTags";
import "./ProductionOrderPage.css";

const WAY = [...LANES.map((lane) => lane.key), STEP.DONE];

function getSteps(step) {
  const reached = Math.max(0, WAY.indexOf(step));
  return WAY.map((key, index) => ({ key, label: getStepLabel(key), done: index < reached || step === STEP.DONE, current: index === reached && step !== STEP.DONE }));
}

function getSummary(item, area) {
  if (item.isBlocked) return getStoppedSummary(item.order);
  if (item.problem) return { eyebrow: "Espera a Diseño", title: "Tiene un problema", detail: item.problem };
  if (item.stop) return { eyebrow: `${getStepLabel(item.step)} · ${item.stop.since}`, title: "Trabajo parado", detail: item.stop.reason };
  const summary = { eyebrow: item.printer?.name || area.label, detail: item.returned && `Entrega la devolvió: ${item.returned}` };
  if (item.step === STEP.SHARE) return { ...summary, title: "Falta elegir la impresora" };
  if (item.step === STEP.DONE) return { ...summary, title: "Este archivo está listo" };
  return { ...summary, title: getStepLabel(item.step) };
}

function getPrimary(item, { isLeader, busy }) {
  if (item.isBlocked) return null;
  if (item.problem) return { key: "withdraw", label: busy ? "Guardando…" : "Ya se resolvió" };
  if (item.stop) return { key: "resume", label: busy ? "Guardando…" : "Seguir" };
  if (busy) return { key: "next", label: "Guardando…" };
  if (item.step === STEP.SHARE) return isLeader ? { key: "back", label: "Volver a repartir" } : null;
  return item.step === STEP.DONE ? null : { key: "next", label: getStepAction(item.step) };
}

// What the order has in any area, only to follow it. The ones of this person open from here.
function OtherFiles({ files, own, onOpen }) {
  return (
    <OrderPageCard title="Lo demás de esta orden" className="op-wide">
      <ul className="pw-others">
        {files.map((file) => (
          <li key={file.id}>
            <i><BoardIcon name={getPrintType(file.print_type)?.code || "file"} size={18} /></i>
            <div>
              <b title={file.filename}>{getFileName(file)}</b>
              <small>{[describeWorkPlace(file), file.printer_name, file.assigned_name].filter(Boolean).join(" · ")}</small>
            </div>
            <WorkTag>{getStepLabel(getFileStep(file))}</WorkTag>
            {own.has(file.id) && <button type="button" className="op-button" aria-label={`Ver ${getFileName(file)}`} onClick={() => onOpen(file.id)}>Ver</button>}
          </li>
        ))}
      </ul>
    </OrderPageCard>
  );
}

export default function ProductionOrderPage({
  item,
  area,
  isLeader = false,
  // The files of this order that this person can open: a Set of ids.
  own,
  // { [profileId]: name }
  names,
  // Changes when the order may have changed.
  revision,
  canTransfer = false,
  onAction,
  onOpenFile,
  onBack,
  // This file is being saved, or its link prepared.
  busy = false,
  downloading = false,
  review = null,
  onAcknowledgeReview,
  acknowledging = false,
  reviewError = "",
}) {
  const [isViewing, setIsViewing] = useState(false);
  const { order: view, file } = item;
  const { order } = view;
  const { files } = useProductionOrderFiles(order.id, revision);
  const others = files.filter((other) => other.id !== file.id);

  const previous = { [STEP.MACHINE]: "Volver a Por hacer", [STEP.FINISH]: "Volver a En máquina" }[item.step];
  const actions = [
    ...(previous && !item.isBlocked ? [{ key: "stepBack", label: previous, icon: "back", plain: true, disabled: busy }] : []),
    ...(item.step === STEP.DONE && item.isOpen ? [{ key: "reopen", label: "Volver a terminación", icon: "back", plain: true, disabled: busy }] : []),
    ...(isLeader && area.isRoom && item.step === STEP.TODO && item.printer ? [{ key: "unassign", label: "Cambiar impresora", icon: "print", plain: true, disabled: busy }] : []),
    ...(item.isOpen && !item.isBlocked && !item.problem && item.step !== STEP.DONE ? [{ key: "problem", label: "El archivo está mal", icon: "alert", plain: true, disabled: busy }] : []),
    ...(canStopWork(item) ? [{ key: "stop", label: "Parar", icon: "pause", plain: true, disabled: busy }] : []),
    ...(canTransfer ? [{ key: "transfer", label: "Transferir", icon: "user", plain: true, disabled: busy }] : []),
    { key: "download", label: downloading ? "Preparando…" : "Descargar archivo", icon: "download", description: `Descargar ${item.name}`, disabled: downloading },
  ];
  const run = (action) => (action.key === "back" ? onBack() : onAction(action.key, item));

  return (
    <WorkPage
      title={view.client}
      tags={[
        { label: `Orden ${view.code}` },
        view.urgent && { label: "911 · Urgente", alert: true },
        item.isExpress && { label: "Express", tone: "express" },
        item.returned && { label: "Devuelta por Entrega", alert: true },
        item.problem && { label: "Espera a Diseño", alert: true },
        item.stop && { label: "Parado", tone: "partial" },
      ].filter(Boolean)}
      documentTitle={`${item.name} · ${view.code}`}
      subject={item}
      actions={actions}
      onAction={run}
      backLabel="Regresar a los trabajos"
      onBack={onBack}
    >
      <OrderReviewCard pendingReview={review} onAcknowledge={onAcknowledgeReview} acknowledging={acknowledging} error={reviewError} />
      {item.answer && <BoardNote tone="delivery" role="status"><b>Diseño respondió.</b> {item.answer}</BoardNote>}
      <div className="op-grid">
        <div className="op-work">
          <OrderPageCard
            title={shortenFileName(item.name)}
            className="op-wide"
            aside={(
              <div className="pw-tags">
                {item.place && <WorkTag>{item.place}</WorkTag>}
                {item.type && <WorkTag tone="kind" icon={item.type.code}>{item.type.label}</WorkTag>}
                {item.materials && <WorkTag>{item.materials}</WorkTag>}
                {file.termination_name && <WorkTag>{file.termination_name}</WorkTag>}
                {item.by && <WorkTag icon="user">{item.by}</WorkTag>}
              </div>
            )}
          >
            <button type="button" className="pw-picture" aria-label={`Ver ${file.filename}`} title="Ver más grande" onClick={() => setIsViewing(true)}>
              <OrderFileThumbnail url={file.url} name={file.filename} sizeBytes={file.order_files?.size_bytes} />
            </button>
          </OrderPageCard>
          <OrderWorkCard order={order} readOnly value={order.description || ""} empty={{ title: "Sin descripción", hint: "La escribe quien preparó la orden." }} />
          <OrderPageCard title="Voucher"><OrderVoucher order={order} empty={{ title: "Sin voucher", hint: "Lo sube quien preparó la orden." }} /></OrderPageCard>
          {others.length > 0 && <OtherFiles files={others} own={own} onOpen={onOpenFile} />}
        </div>
        <aside className="op-side">
          <OrderSummary summary={getSummary(item, area)} steps={getSteps(item.step)} delivery={view.delivery} primary={getPrimary(item, { isLeader, busy })} onPrimary={run} busy={busy} />
          <OrderClientCard order={order} hasReferences={false} facts={[["Vendedor", names[order.seller_id || order.created_by]], ["Diseñador", names[order.designer_id]]]} />
        </aside>
      </div>
      {isViewing && <DesignerAssetReviewDrawer asset={{ url: file.url, name: file.filename, centered: true }} centered onClose={() => setIsViewing(false)} />}
    </WorkPage>
  );
}
