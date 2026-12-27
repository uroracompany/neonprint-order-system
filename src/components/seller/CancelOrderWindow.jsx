// Cancels an order of Sales. `onCancel` receives the reason.
import { SEMI_ADMIN_MIN_REASON_LENGTH } from "../../utils/sellerOrderRules";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = ["El cliente ya no lo necesita", "Orden duplicada", "Datos equivocados"];

export default function CancelOrderWindow({ order, actor, onClose, onCancel, cancelling }) {
  return (
    <ReasonWindow
      order={order}
      title="¿Cancelar esta orden?"
      question="¿Por qué se cancela?"
      reasons={REASONS}
      minLength={actor.isSemiAdmin ? SEMI_ADMIN_MIN_REASON_LENGTH : 1}
      hint="La orden queda como Cancelada. Solo Administración puede reactivarla."
      confirmLabel="Sí, cancelar"
      busyLabel="Cancelando…"
      cancelLabel="Mantener orden"
      danger
      busy={cancelling}
      onClose={onClose}
      onConfirm={onCancel}
    />
  );
}
