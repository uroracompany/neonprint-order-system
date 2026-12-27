// "Mover a otra etapa": where to, who receives it when that stage has one person, and why. `items`: getCatalogItems. `userId`:
// whoever moves it, who can also keep it.
// onConfirm(destination, { personId, detail }).
import { useId, useState } from "react";
import { useRolePeople } from "../../hooks/useRolePeople";
import { ADMIN_MIN_REASON_LENGTH, getDestinations, getMoveReasons } from "../../utils/adminOrderActions";
import PersonPicker from "../workbench/PersonPicker";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

export default function MoveOrderWindow({ order, items, stage, userId, busy, onClose, onConfirm }) {
  const labelId = useId();
  const destinations = getDestinations(items);
  const possible = destinations.filter((destination) => !destination.problem);
  const [chosenKey, setChosenKey] = useState(possible.length === 1 ? possible[0].key : "");
  const [personId, setPersonId] = useState("");
  const chosen = destinations.find(({ key }) => key === chosenKey);
  const role = chosen?.role;
  const problems = destinations.filter(({ problem }) => problem);
  const people = useRolePeople(role, { meId: userId });

  return (
    <ReasonWindow
      order={order}
      title="Mover a otra etapa"
      stage={stage}
      question="¿Por qué la mueves?"
      reasons={chosen ? getMoveReasons(chosen) : []}
      minLength={ADMIN_MIN_REASON_LENGTH}
      hint="Los dos equipos reciben el aviso y el motivo queda en el historial."
      confirmLabel="Mover orden"
      busyLabel="Moviendo…"
      isReady={Boolean(chosen) && (!chosen.needsPerson || Boolean(personId))}
      busy={busy}
      onClose={onClose}
      onConfirm={(detail) => onConfirm(chosen, { personId, detail })}
    >
      <div className="bw-field">
        <span className="bw-label" id={labelId}>¿A dónde?</span>
        <div className="of-reasons" role="group" aria-labelledby={labelId}>
          {destinations.map(({ key, label, problem }) => (
            <button key={key} type="button" className="bw-pill" aria-pressed={key === chosenKey} disabled={busy || Boolean(problem)} title={problem || undefined} onClick={() => { setChosenKey(key); setPersonId(""); }}>{label}</button>
          ))}
        </div>
        {problems.map(({ key, label, problem }) => <small key={key} className="bw-muted">{label}: {problem}</small>)}
      </div>
      {role && (
        <PersonPicker
          label="¿Quién la recibe?"
          people={people.list}
          selectedId={personId}
          onSelect={setPersonId}
          loadingText="Cargando personas…"
          emptyText="No hay nadie activo en esa etapa. Agrégalo en Equipo."
          error={people.failed ? "No se pudo cargar la lista de personas." : ""}
          onRetry={people.retry}
          disabled={busy}
        />
      )}
    </ReasonWindow>
  );
}
