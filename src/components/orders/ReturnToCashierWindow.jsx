// Answers a return of Caja: says what was corrected and gives the order back. Mount it to open it; `handoff` is the open
// return and `onConfirm` gets the note.
import BoardNote from "../workbench/BoardNote";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = ["Cambié el archivo", "Corregí la medida", "Cambié el voucher"];

export default function ReturnToCashierWindow({ order, handoff, busy, onClose, onConfirm }) {
  const { cashier_name: cashier, return_reason: asked } = handoff;
  return (
    <ReasonWindow
      order={order}
      title="Regresar a Caja"
      question="¿Qué corregiste?"
      reasons={REASONS}
      placeholder="Escribe el cambio que hiciste"
      hint={`${cashier && cashier !== "Caja" ? `${cashier}, de Caja,` : "Caja"} recibe la orden con esta nota.`}
      confirmLabel="Regresar a Caja"
      busyLabel="Regresando…"
      stage="quote"
      onTop
      busy={busy}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      {asked && <BoardNote role="note"><b>Caja pidió:</b> {asked}</BoardNote>}
    </ReasonWindow>
  );
}
