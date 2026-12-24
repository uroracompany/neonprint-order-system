import { useId, useState } from "react";
import { normalizeOrderStatus, ORDER_STATUS } from "../../utils/constants";
import { getOrderFiles, getPreviewImage } from "../../utils/orderAssets";
import { getOrderReturnTitle } from "../../utils/orderStage";
import { WorkbenchDetailTabs, WorkbenchNextActionBanner, WorkbenchTabPanel } from "../workbench/WorkbenchDetailParts";

const TABS = [["info", "Información"], ["files", "Archivos"], ["history", "Historial"]];

// This is guidance only. Assignment and handoff buttons stay with their existing handlers.
function getSellerNextAction(order, { designerName, returned, returnedByCashier, canAssign, canSendToProduction }) {
  const status = normalizeOrderStatus(order.status);
  if (order.is_archived || status === ORDER_STATUS.CANCELLED || status === ORDER_STATUS.IN_DELIVERED) return null;
  if (order.operational_status === "blocked") {
    return { id: "blocked", tone: "danger", title: "Orden bloqueada", detail: "Consulta con Administración antes de continuar." };
  }
  if (returned) {
    return { id: "returned", tone: "warning", title: getOrderReturnTitle(order, returnedByCashier), detail: "Revisa el motivo de la devolución en Información antes de continuar." };
  }
  if (status === ORDER_STATUS.PENDING && canAssign) {
    if (order.order_design_type === "INTERNAL_DESING") {
      return { id: "design", tone: "info", title: "Envía la orden a Diseño", detail: "Selecciona al diseñador responsable para iniciar el trabajo.", cta: { label: "Enviar a Diseño" } };
    }
    if (order.order_design_type === "EXTERNAL_DESING") {
      if (!getOrderFiles(order).length || !getPreviewImage(order)) {
        return { id: "missing-files", tone: "warning", title: "Faltan adjuntos", detail: "En Editar orden, completa los archivos de diseño y la imagen de orden de trabajo." };
      }
      return { id: "cashier", tone: "info", title: "Envía la orden a Caja", detail: "Revisa el diseño externo y la imagen de orden de trabajo en Archivos." };
    }
  }
  if (status === ORDER_STATUS.IN_DESIGN) {
    return { id: "designing", tone: "info", title: designerName ? `En Diseño con ${designerName}` : "En Diseño", detail: "Cuando el diseño esté listo, la orden pasará a Caja." };
  }
  if (canSendToProduction) {
    return { id: "production", tone: "success", title: "Producción autorizada", detail: "Asigna el trabajo al equipo de Producción." };
  }
  return null;
}

export default function SellerOrderDetail({ order, children, files, history, flow = null, fileCount, management, initialTab = "info", getNextAction = getSellerNextAction, onRunPrimary, ...context }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const idPrefix = useId();
  const panel = { activeTab, idPrefix };
  const tabs = typeof fileCount === "number"
    ? TABS.map(([key, label]) => [key, key === "files" ? `${label} (${fileCount.toLocaleString("es-DO")})` : label])
    : TABS;

  // Designer drawer layout: tabs on top, then the progress, the next-step banner and the order information.
  if (flow) {
    return (
      <>
        <WorkbenchDetailTabs {...panel} tabs={management ? [...tabs, ["management", "Gestión"]] : tabs} onChange={setActiveTab} />
        <WorkbenchTabPanel {...panel} tab="info" keepMounted>
          {flow}
          <WorkbenchNextActionBanner action={getNextAction(order, context)} onRun={onRunPrimary} />
          {children}
        </WorkbenchTabPanel>
        <WorkbenchTabPanel {...panel} tab="files">{files}</WorkbenchTabPanel>
        <WorkbenchTabPanel {...panel} tab="history" keepMounted>{history}</WorkbenchTabPanel>
        {management && (
          <WorkbenchTabPanel {...panel} tab="management" keepMounted>
            <section className="sa-op-management" aria-label="Acciones de la orden">
              {management}
            </section>
          </WorkbenchTabPanel>
        )}
      </>
    );
  }

  return (
    <>
      <WorkbenchNextActionBanner action={getNextAction(order, context)} onRun={onRunPrimary} />
      <div>
        <WorkbenchDetailTabs {...panel} tabs={TABS} onChange={setActiveTab} />
        <WorkbenchTabPanel {...panel} tab="info" keepMounted>{children}</WorkbenchTabPanel>
        <WorkbenchTabPanel {...panel} tab="files">
          {files || <p className="order-detail-section" role="status">Esta orden aún no tiene archivos adjuntos.</p>}
        </WorkbenchTabPanel>
        <WorkbenchTabPanel {...panel} tab="history" keepMounted>{history}</WorkbenchTabPanel>
      </div>
    </>
  );
}
