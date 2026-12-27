// "Agregar empleado", with `person` null, or everything of one: name, email, where they work, their password and whether they can enter.
// isMe: the person who looks keeps their place and their access, so that they cannot leave themselves out. onSaved(message).
import { useState } from "react";
import { restoreEmployee, retireEmployee, saveEmployee, setEmployeeActive } from "../../services/adminPeopleService";
import { getRole, getRoleOptions } from "../../utils/adminTeamView";
import { getAdminPasswordPolicyError } from "../../utils/employeeFormValidation";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ConfirmWindow from "../workbench/ConfirmWindow";
import TextField from "../workbench/TextField";
import AdminTiles from "./AdminTiles";
import PillField from "./PillField";

export default function EmployeeWindow({ person, isMe = false, onSaved, onClose }) {
  const [form, setForm] = useState({ name: person?.name || "", email: person?.email || "", role: person?.role || "", password: "" });
  // The question that is open: "stop" or "retire".
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const change = (key) => (value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setProblem("");
  };
  const name = person?.name || person?.email || "Sin nombre";
  const isRetired = Boolean(person?.deleted_at);
  const isStopped = person?.employment_status === false;
  const isComplete = form.name.trim() && form.email.trim() && form.role && (person || form.password);
  const isSame = person && !form.password && form.name.trim() === (person.name || "") && form.email.trim() === (person.email || "") && form.role === person.role;

  const run = async (request, message) => {
    setBusy(true);
    setProblem("");
    const { error } = await request();
    if (error) setProblem(error.message);
    else await onSaved(message);
    setBusy(false);
    setQuestion("");
  };
  const save = (event) => {
    event.preventDefault();
    const refused = form.password && getAdminPasswordPolicyError(form.password);
    if (refused) setProblem(refused);
    else void run(() => saveEmployee(person?.id || null, form), person ? "Cambios guardados" : `${form.name.trim()} ya puede entrar`);
  };
  const QUESTIONS = {
    stop: {
      title: `¿Desactivar a ${name}?`,
      hint: "Deja de entrar al sistema desde ahora. Lo que hizo se conserva, y puedes activarlo cuando quieras.",
      confirmLabel: "Desactivar",
      onConfirm: () => run(() => setEmployeeActive(person.id, false), `${name} ya no puede entrar`),
    },
    retire: {
      title: `¿Dar de baja a ${name}?`,
      hint: "Es para quien ya no trabaja aquí: deja de entrar y sale de las listas. Lo que hizo se conserva.",
      confirmLabel: "Dar de baja",
      onConfirm: () => run(() => retireEmployee(person.id), `${name} quedó de baja`),
    },
  };

  if (isRetired) {
    return (
      <BoardWindow
        title={name}
        busy={busy}
        onClose={onClose}
        footer={<div className="bw-buttons bw-buttons--end"><button type="button" className="bw-button" disabled={busy} onClick={() => run(() => restoreEmployee(person.id), `${name} volvió al equipo`)}>{busy ? "Guardando…" : "Volver al equipo"}</button></div>}
      >
        <AdminTiles tiles={[{ label: "Trabajaba en", value: getRole(person.role).label }, { label: "Correo", value: person.email || "Sin correo" }, { label: "Estado", value: "De baja", alert: true }]} />
        {problem && <BoardNote>{problem}</BoardNote>}
      </BoardWindow>
    );
  }
  return (
    <BoardWindow
      title={person ? "Editar empleado" : "Agregar empleado"}
      busy={busy}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          {person && !isMe && <button type="button" className="bw-link" disabled={busy} onClick={() => setQuestion("retire")}>Dar de baja</button>}
          {person && !isMe && (isStopped
            ? <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={() => run(() => setEmployeeActive(person.id, true), `${name} ya puede entrar`)}>Activar</button>
            : <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={() => setQuestion("stop")}>Desactivar</button>)}
          {!person && <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>}
          <button type="submit" form="ad-employee" className="bw-button" disabled={busy || !isComplete || isSame}>{busy ? "Guardando…" : person ? "Guardar cambios" : "Agregar empleado"}</button>
        </div>
      )}
    >
      <form id="ad-employee" className="bw-form" noValidate onSubmit={save}>
        {isStopped && <BoardNote>{name} no puede entrar al sistema.</BoardNote>}
        <TextField label="Nombre" value={form.name} disabled={busy} onChange={change("name")} />
        <TextField label="Correo" type="email" placeholder="Con este correo entra al sistema" value={form.email} disabled={busy} onChange={change("email")} />
        {!isMe && <PillField label="¿Dónde trabaja?" options={getRoleOptions(person?.role)} value={form.role} disabled={busy} onChange={change("role")} />}
        {/* It is written in sight: whoever creates it gives it to the employee. */}
        <TextField label={person ? "Contraseña nueva" : "Contraseña"} autoComplete="new-password" placeholder={person ? "Vacía si sigue igual" : "Más de 12 letras o números"} value={form.password} disabled={busy} onChange={change("password")} />
        {problem && <BoardNote>{problem}</BoardNote>}
      </form>
      {question && <ConfirmWindow {...QUESTIONS[question]} busyLabel="Guardando…" danger busy={busy} onClose={() => setQuestion("")} />}
    </BoardWindow>
  );
}
