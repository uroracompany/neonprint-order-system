// A new printer of `area` (`printer` null) or the changes of one. `onSaved(message)`.
import { useState } from "react";
import { savePrinter } from "../../services/productionService";
import { getPrintTypes } from "../../utils/constants";
import { toUserMessage } from "../../utils/userFacingError";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ChoiceField from "../workbench/ChoiceField";
import TextField from "../workbench/TextField";

const USE = [{ value: true, label: "En uso" }, { value: false, label: "Fuera de uso" }];

export default function PrinterWindow({ area, printer, onSaved, onClose }) {
  const [name, setName] = useState(printer?.name || "");
  const [type, setType] = useState(printer?.print_type || "");
  const [isActive, setIsActive] = useState(printer?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const types = getPrintTypes(area.code).map(({ code, shortLabel }) => ({ value: code, label: shortLabel, icon: code }));
  // What waits for it no longer fits, and goes back to the leader.
  const returnsWork = area.leader_id && printer?.is_active && (!isActive || type !== printer.print_type);
  const isSame = printer && name.trim() === printer.name && type === printer.print_type && isActive === printer.is_active;

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    const { error } = await savePrinter({ id: printer?.id, name: name.trim(), type, isActive });
    if (error) setProblem(toUserMessage(error, "No se pudo guardar la impresora.", { context: "admin-production" }).message);
    else await onSaved(printer ? `${name.trim()}: cambios guardados` : `${name.trim()} ya aparece en Producción`);
    setBusy(false);
  };

  return (
    <BoardWindow
      title={printer ? "Editar impresora" : `Agregar impresora a ${area.label}`}
      stage="production"
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="submit" form="pa-printer" className="bw-button" disabled={busy || !name.trim() || !type || isSame}>{busy ? "Guardando…" : printer ? "Guardar" : "Agregar"}</button>
        </div>
      )}
    >
      <form id="pa-printer" className="bw-form" onSubmit={save}>
        <TextField label="Nombre" placeholder="Como le dicen en el taller" maxLength={40} value={name} disabled={busy} onChange={setName} />
        <ChoiceField label="¿Qué imprime?" options={types} value={type} disabled={busy} onChange={setType} />
        {printer && <ChoiceField label="¿Está trabajando?" options={USE} value={isActive} disabled={busy} onChange={setIsActive} />}
        {returnsWork && <BoardNote tone="quote" role="note">Lo que espera en esta impresora vuelve a quien reparte.</BoardNote>}
        {problem && <BoardNote>{problem}</BoardNote>}
      </form>
    </BoardWindow>
  );
}
