// Before taking the stage that somebody else has: they lose it, so they are told why. Mount it to open it; `onConfirm` gets the reason.
import { SEMI_ADMIN_MIN_REASON_LENGTH } from "../../utils/semiAdminOrderRules";
import { getOrderStage } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = ["No está en el local", "El cliente está esperando", "Tiene mucho trabajo"];

export default function TakeWindow({ order, area, holderName, busy, onClose, onConfirm }) {
  const action = `Tomar ${area}`;
  return (
    <ReasonWindow
      order={order}
      title={action}
      question="¿Por qué la tomas?"
      reasons={REASONS}
      minLength={SEMI_ADMIN_MIN_REASON_LENGTH}
      confirmLabel={action}
      busyLabel="Guardando…"
      stage={getOrderStage(order.status).stage}
      onTop
      busy={busy}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <BoardNote tone="quote" role="note">La tiene {holderName || area}. Recibirá un aviso con el motivo.</BoardNote>
    </ReasonWindow>
  );
}
