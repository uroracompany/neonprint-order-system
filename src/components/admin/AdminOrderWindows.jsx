// The windows of what Administración does with one order. The page runs each step.
// - dialog: { key, order, move }, the action that opened it; `move`: the way chosen when it goes to Producción. catalog: readOrderCatalog.
// - onCommand(action, { payload, reason, done, failure }): runs one of the catalogue. onDialog(dialog): goes on to another window.
import { AUTOMATIC_REASONS, ADMIN_MIN_REASON_LENGTH, REASON_WINDOWS, getBlockPayload, getCatalogItems, getPaymentOptions, toReason } from "../../utils/adminOrderActions";
import { getOrderStage } from "../../utils/orderStage";
import AdminManageFilesModal from "../orders/AdminManageFilesModal";
import ArchiveOrderWindow from "../orders/ArchiveOrderWindow";
import ProductionAssignmentModal from "../orders/ProductionAssignmentModal";
import { AssignModal } from "../ui/AssignModal";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import AdminEditWindow from "./AdminEditWindow";
import AdminPaymentWindow from "./AdminPaymentWindow";
import MoveOrderWindow from "./MoveOrderWindow";

const PEOPLE = {
  assign_seller: { role: "seller", area: "Ventas", field: "seller_id" },
  set_designer_assignee: { role: "designer", area: "Diseño", field: "designer_id" },
  set_quote_assignee: { role: "quote", area: "Caja", field: "quote_id" },
  set_delivery_assignee: { role: "delivery", area: "Entrega", field: "delivery_id" },
};

export default function AdminOrderWindows({ dialog, catalog, busy, clientFields, onCommand, onDialog, onClose, onSaveChanges, onArchive, onFilesClosed }) {
  const { key, order } = dialog;
  const { stage } = getOrderStage(order.status);
  const items = getCatalogItems(catalog);
  const find = (action) => items.find((item) => item.key === action);
  const frame = { order, busy, onClose };

  if (REASON_WINDOWS[key]) {
    const { done, failure, ...words } = REASON_WINDOWS[key];
    const payload = key === "block_order" ? getBlockPayload(order, clientFields.userId) : {};
    return <ReasonWindow {...frame} {...words} stage={stage} minLength={ADMIN_MIN_REASON_LENGTH} onConfirm={(detail) => onCommand(key, { payload, reason: toReason(detail), done, failure })} />;
  }
  if (PEOPLE[key]) {
    const { role, area, field } = PEOPLE[key];
    return (
      <AssignModal
        open
        order={order}
        title={order[field] ? `Cambiar ${area}` : `Asignar ${area}`}
        role={role}
        filterActive
        withoutId={order[field] || ""}
        confirmLabel="Guardar cambio"
        loading={busy}
        onClose={onClose}
        onConfirm={(personId) => onCommand(key, { payload: { target_user_id: personId }, reason: AUTOMATIC_REASONS.person, done: `${area} cambió de persona. Los dos recibieron el aviso.`, failure: "No se pudo cambiar a la persona." })}
      />
    );
  }
  if (key === "reassign_production" || key === "route_production") {
    const isMove = key === "route_production";
    return (
      <ProductionAssignmentModal
        open
        order={order}
        title={isMove ? undefined : "Cambiar quién la hace"}
        loading={busy}
        onClose={onClose}
        onConfirm={(assignments) => onCommand(key, {
          payload: { area_assignments: assignments },
          reason: isMove ? dialog.reason : AUTOMATIC_REASONS.person,
          done: isMove ? "Enviada a Producción" : "Producción cambió de persona",
          failure: isMove ? "No se pudo enviar la orden a Producción." : "No se pudo cambiar a la persona.",
        })}
      />
    );
  }
  if (key === "move") {
    return (
      <MoveOrderWindow
        {...frame}
        items={items}
        stage={stage}
        onConfirm={(destination, { personId, detail }) => {
          const reason = toReason(detail);
          // Producción also asks who makes each file.
          if (destination.key === "route_production") onDialog({ key: "route_production", order, reason });
          else onCommand(destination.key, { payload: personId ? { target_user_id: personId } : {}, reason, done: destination.key === "mark_delivered" ? "Orden entregada" : `Enviada a ${destination.label}`, failure: "No se pudo mover la orden." });
        }}
      />
    );
  }
  if (key === "pay") {
    return (
      <AdminPaymentWindow
        {...frame}
        options={getPaymentOptions(catalog)}
        onConfirm={({ status, code }) => onCommand("register_payment", { payload: { payment_status: status, ...(code ? { invoice_number: code } : {}) }, reason: AUTOMATIC_REASONS.payment, done: "Pago guardado", failure: "No se pudo guardar el pago." })}
      />
    );
  }
  if (key === "edit") return <AdminEditWindow order={order} canChangePriority={Boolean(find("set_priority"))} clientFields={clientFields} onClose={onClose} onSave={onSaveChanges} />;
  if (key === "archive") return <ArchiveOrderWindow order={order} hint="Sale de tu lista. La sigues encontrando con el buscador." loading={busy} onClose={onClose} onConfirm={onArchive} />;
  if (key === "manage_files") return <AdminManageFilesModal open order={order} onClose={onFilesClosed} capabilities={find("manage_files")?.requirements?.capabilities || []} />;
  return null;
}
