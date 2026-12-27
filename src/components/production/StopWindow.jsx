// Stops a file where it is, or all the ones of its machine, and says why (ADR 0019). Mount it to open it.
// - others: the files of its machine that can also be stopped. onConfirm(reason, items).
import { useState } from "react";
import { shortenFileName } from "../../utils/fileValidation";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = ["Máquina dañada", "Falta material", "Se fue la luz", "Espera respuesta del cliente"];

export default function StopWindow({ item, others, busy = false, onConfirm, onClose }) {
  const [isAll, setIsAll] = useState(false);
  const scope = (label, all) => <button type="button" className="bw-pill" aria-pressed={isAll === all} disabled={busy} onClick={() => setIsAll(all)}>{label}</button>;
  return (
    <ReasonWindow
      order={item.order.order}
      title="Parar trabajo"
      question={`¿Por qué se para ${shortenFileName(item.name)}?`}
      reasons={REASONS}
      placeholder="O escribe otro motivo"
      extra={others.length > 0 && (
        <div className="bw-field">
          <span className="bw-label">¿Qué se para?</span>
          <div className="of-reasons" role="group" aria-label="¿Qué se para?">
            {scope("Solo este archivo", false)}
            {scope(`Todo lo de ${item.machine.name} (${others.length + 1})`, true)}
          </div>
        </div>
      )}
      hint="Se queda en su paso, marcado, hasta que pulses Seguir. Ventas y Administración ven el motivo."
      confirmLabel="Parar"
      busyLabel="Guardando…"
      stage="production"
      busy={busy}
      onClose={onClose}
      onConfirm={(reason) => onConfirm(reason, isAll ? [item, ...others] : [item])}
    />
  );
}
