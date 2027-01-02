// The windows of the steps that Administración does with the role of Diseño or Control de caja. Entrega and Producción bring their own.
// - action: the key of the button that opened it. onSend(personId): who has it in Diseño. clientFields, clientLock: as in AdminEditWindow.
import { getMissingExpressFiles } from "../../utils/expressRules";
import AdminEditWindow from "../admin/AdminEditWindow";
import ExpressFilesWindow from "../express/ExpressFilesWindow";
import { AssignModal } from "../ui/AssignModal";

export default function HatWindows({ action, order, userId, busy, clientFields, clientLock, onClose, onSend, onSaveChanges, onUploadFiles }) {
  if (action === "edit") return <AdminEditWindow order={order} clientLock={clientLock} clientFields={clientFields} onClose={onClose} onSave={onSaveChanges} />;
  if (action === "express_file") return <ExpressFilesWindow order={order} missing={getMissingExpressFiles(order)} onClose={onClose} onSave={onUploadFiles} />;
  if (action !== "send_to_designer") return null;
  return (
    <AssignModal
      open
      order={order}
      role="designer"
      filterActive
      withMe
      currentUserId={userId}
      defaultUserId={order.designer_id || ""}
      loading={busy}
      onClose={onClose}
      onConfirm={onSend}
    />
  );
}
