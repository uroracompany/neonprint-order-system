// Somebody of the team: where they work, what they did each month and the way to stop or bring back their access. `view`: presentPerson.
// isMe: the person who looks, who cannot leave themselves out. onSaved(message).
import { useState } from "react";
import { restoreEmployee, retireEmployee, setEmployeeActive } from "../../services/adminPeopleService";
import SmallColumns from "../charts/SmallColumns";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ConfirmWindow from "../workbench/ConfirmWindow";
import AdminTiles from "./AdminTiles";
import "./Admin.css";

export default function PersonWindow({ view, isMe, onEdit, onSaved, onClose }) {
  const { id, name, person, isActive, isRetired, months } = view;
  // The question that is open: "stop" or "retire".
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const change = async (request, message) => {
    setBusy(true);
    setProblem("");
    const { error } = await request;
    if (error) setProblem(error.message);
    else await onSaved(message);
    setBusy(false);
    setQuestion("");
  };
  const QUESTIONS = {
    stop: {
      title: `¿Desactivar a ${name}?`,
      hint: "Deja de entrar al sistema desde ahora. Lo que hizo se conserva, y puedes activarlo cuando quieras.",
      confirmLabel: "Desactivar",
      onConfirm: () => change(setEmployeeActive(id, false), `${name} ya no puede entrar`),
    },
    retire: {
      title: `¿Dar de baja a ${name}?`,
      hint: "Es para quien ya no trabaja aquí: deja de entrar y sale de las listas. Lo que hizo se conserva.",
      confirmLabel: "Dar de baja",
      onConfirm: () => change(retireEmployee(id), `${name} quedó de baja`),
    },
  };

  return (
    <BoardWindow
      title={name}
      stage={view.stage}
      wide
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          {!isRetired && !isMe && <button type="button" className="bw-link" disabled={busy} onClick={() => setQuestion("retire")}>Dar de baja</button>}
          {!isRetired && !isMe && isActive && <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={() => setQuestion("stop")}>Desactivar</button>}
          {!isRetired && !isActive && <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={() => change(setEmployeeActive(id, true), `${name} ya puede entrar`)}>{busy ? "Activando…" : "Activar"}</button>}
          {isRetired
            ? <button type="button" className="bw-button" disabled={busy} onClick={() => change(restoreEmployee(id), `${name} volvió al equipo`)}>{busy ? "Guardando…" : "Volver al equipo"}</button>
            : <button type="button" className="bw-button" disabled={busy} onClick={onEdit}>Editar datos</button>}
        </div>
      )}
    >
      <AdminTiles tiles={[{ label: "Trabaja en", value: view.role }, { label: "Correo", value: person.email || "Sin correo" }, { label: "Estado", value: view.state, alert: !isActive }]} />
      {months && (
        <section className="ad-part">
          <h3>{view.chart}</h3>
          <SmallColumns items={months} label={`${view.chart}: ${months.map((month) => `${month.label} ${month.text}`).join(", ")}`} />
        </section>
      )}
      {problem && <BoardNote>{problem}</BoardNote>}
      {question && <ConfirmWindow {...QUESTIONS[question]} busyLabel="Guardando…" danger busy={busy} onClose={() => setQuestion("")} />}
    </BoardWindow>
  );
}
