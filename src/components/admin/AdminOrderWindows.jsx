// The windows of what Administración does with one order. The page runs each step.
// - dialog: { key, order }, the action that opened it. catalog: readOrderCatalog.
// - onCommand(action, { payload, reason, done, failure }): runs one of the catalogue.
import { AUTOMATIC_REASONS, ADMIN_MIN_REASON_LENGTH, REASON_WINDOWS, getBlockPayload, getCatalogItems, toReason } from "../../utils/adminOrderActions";
import { getOrderStage } from "../../utils/orderStage";
import ArchiveOrderWindow from "../orders/ArchiveOrderWindow";
import ProductionAssignmentModal from "../orders/ProductionAssignmentModal";
import { AssignModal } from "../ui/AssignModal";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import MoveOrderWindow from "./MoveOrderWindow";

const PEOPLE = {
  set_designer_assignee: { role: "designer", area: "Diseño", field: "designer_id", withMe: true },
  set_delivery_assignee: { role: "delivery", area: "Entrega", field: "delivery_id" },
};

export default function AdminOrderWindows({ dialog, catalog, busy, userId, onCommand, onClose, onArchive }) {
  const { key, order } = dialog;
  const { stage } = getOrderStage(order.status);
  const frame = { order, busy, onClose };

  if (REASON_WINDOWS[key]) {
    const { done, failure, ...words } = REASON_WINDOWS[key];
    const payload = key === "block_order" ? getBlockPayload(order, userId) : {};
    return <ReasonWindow {...frame} {...words} stage={stage} minLength={ADMIN_MIN_REASON_LENGTH} onConfirm={(detail) => onCommand(key, { payload, reason: toReason(detail), done, failure })} />;
  }
  if (PEOPLE[key]) {
    const { role, area, field, withMe } = PEOPLE[key];
    return (
      <AssignModal
        open
        order={order}
        title={order[field] ? `Cambiar ${area}` : `Asignar ${area}`}
        role={role}
        filterActive
        withoutId={order[field] || ""}
        withMe={withMe && order[field] !== userId}
        currentUserId={userId}
        confirmLabel="Guardar cambio"
        loading={busy}
        onClose={onClose}
        onConfirm={(personId) => onCommand(key, { payload: { target_user_id: personId }, reason: AUTOMATIC_REASONS.person, done: `${area} cambió de persona. Los dos recibieron el aviso.`, failure: "No se pudo cambiar a la persona." })}
      />
    );
  }
  if (key === "reassign_production") {
    return (
      <ProductionAssignmentModal
        {...frame}
        onConfirm={(assignments) => onCommand(key, { payload: { area_assignments: assignments }, reason: AUTOMATIC_REASONS.person, done: "Producción cambió de persona", failure: "No se pudo cambiar a la persona." })}
      />
    );
  }
  if (key === "move") {
    return (
      <MoveOrderWindow
        {...frame}
        items={getCatalogItems(catalog)}
        stage={stage}
        userId={userId}
        onConfirm={(destination, { personId, detail }) => onCommand(destination.key, {
          payload: personId ? { target_user_id: personId } : {},
          reason: toReason(detail),
          done: destination.key === "mark_delivered" ? "Orden entregada" : `Enviada a ${destination.label}`,
          failure: "No se pudo mover la orden.",
        })}
      />
    );
  }
  if (key === "archive") return <ArchiveOrderWindow order={order} hint="Sale de tu lista. La sigues encontrando con el buscador." loading={busy} onClose={onClose} onConfirm={onArchive} />;
  return null;
}
