// Chooses who leads the area, or that nobody does. `people`: the active ones of the area. `onSaved(message)`.
import { useState } from "react";
import { setAreaLeader } from "../../services/productionService";
import { toUserMessage } from "../../utils/userFacingError";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import PersonPicker from "../workbench/PersonPicker";

const NOBODY = "nobody";

export default function LeaderWindow({ area, people, onSaved, onClose }) {
  const current = area.leader_id || NOBODY;
  const [selectedId, setSelectedId] = useState(current);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const options = [
    ...people.map((person) => ({ id: person.id, name: person.name || person.email })),
    { id: NOBODY, name: "Nadie", detail: "Cada persona recibe lo que le asignen" },
  ];

  const save = async () => {
    setBusy(true);
    setProblem("");
    const { error } = await setAreaLeader(area.code, selectedId === NOBODY ? null : selectedId);
    if (error) setProblem(toUserMessage(error, "No se pudo guardar el líder.", { context: "admin-production" }).message);
    else {
      const name = options.find((option) => option.id === selectedId)?.name;
      await onSaved(selectedId === NOBODY ? `${area.label} trabaja sin líder` : `${name} lidera ${area.label}`);
    }
    setBusy(false);
  };

  return (
    <BoardWindow
      title={`Líder de ${area.label}`}
      description="Desde ahora le llega todo lo nuevo. Lo que ya tiene impresora sigue donde está."
      stage="production"
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={busy || selectedId === current} onClick={save}>{busy ? "Guardando…" : "Guardar"}</button>
        </div>
      )}
    >
      <PersonPicker label="¿Quién reparte el trabajo?" people={options} selectedId={selectedId} onSelect={setSelectedId} disabled={busy} />
      {problem && <BoardNote>{problem}</BoardNote>}
    </BoardWindow>
  );
}
