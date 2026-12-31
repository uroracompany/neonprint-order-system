// The windows of the steps that Administración does with the role of Atención, Diseño or Caja. Entrega and Producción bring their own.
// - action: the key of the button that opened it. command(action, payload, words, reason): runs it and closes the window if it was
//   saved. clientFields, clientLock: as in AdminEditWindow.
import { ADMIN_MIN_REASON_LENGTH, toReason } from "../../utils/adminOrderActions";
import { getMissingExpressFiles } from "../../utils/expressRules";
import { getReturnTarget } from "../../utils/orderReturn";
import AdminEditWindow from "../admin/AdminEditWindow";
import ExpressFilesWindow from "../express/ExpressFilesWindow";
import ProductionAssignmentModal from "../orders/ProductionAssignmentModal";
import ReturnOrderWindow from "../orders/ReturnOrderWindow";
import { AssignModal } from "../ui/AssignModal";

const SENDS = {
  send_to_designer: { role: "designer", area: "Diseño", field: "designer_id", command: "route_design" },
  send_to_quote: { role: "quote", area: "Caja", field: "quote_id", command: "route_quote" },
};

export default function HatWindows({ action, order, userId, busy, clientFields, clientLock, onClose, command, onSaveChanges, onUploadFiles }) {
  if (action === "edit") return <AdminEditWindow order={order} clientLock={clientLock} clientFields={clientFields} onClose={onClose} onSave={onSaveChanges} />;
  if (action === "express_file") return <ExpressFilesWindow order={order} missing={getMissingExpressFiles(order)} onClose={onClose} onSave={onUploadFiles} />;
  if (action === "route_production") {
    return (
      <ProductionAssignmentModal
        open
        order={order}
        loading={busy}
        onClose={onClose}
        onConfirm={(assignments) => command("route_production", { area_assignments: assignments }, { done: "Enviada a Producción", failure: "No se pudo enviar la orden a Producción." })}
      />
    );
  }
  if (action === "return" || action === "return_to_sales") {
    const to = action === "return_to_sales" ? "sales" : getReturnTarget(order);
    return (
      <ReturnOrderWindow
        order={order}
        to={to}
        minLength={ADMIN_MIN_REASON_LENGTH}
        busy={busy}
        onClose={onClose}
        onConfirm={(reason) => command(to === "sales" ? "route_sales" : "return_to_design", {}, { done: to === "sales" ? "Orden devuelta" : "Devuelta a Diseño", failure: "No se pudo devolver la orden." }, toReason(reason))}
      />
    );
  }
  const send = SENDS[action];
  if (!send) return null;
  return (
    <AssignModal
      open
      order={order}
      role={send.role}
      filterActive
      withMe
      currentUserId={userId}
      defaultUserId={order[send.field] || ""}
      loading={busy}
      onClose={onClose}
      onConfirm={(personId) => command(send.command, { target_user_id: personId }, {
        done: personId === userId ? `Ahora ${send.area} la llevas tú` : `Enviada a ${send.area}`,
        failure: `No se pudo enviar la orden a ${send.area}.`,
      })}
    />
  );
}
