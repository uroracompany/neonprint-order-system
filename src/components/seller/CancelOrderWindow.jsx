// Cancels an order that nobody paid, for whoever attends the client. `onCancel` receives the reason. minLength: the least it has to say.
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = ["El cliente ya no lo necesita", "Orden duplicada", "Datos equivocados"];

export default function CancelOrderWindow({ order, minLength = 1, onClose, onCancel, cancelling }) {
  return (
    <ReasonWindow
      order={order}
      title="¿Cancelar esta orden?"
      question="¿Por qué se cancela?"
      reasons={REASONS}
      minLength={minLength}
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
