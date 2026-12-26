// "Agregar empleado", with `person` null, or the changes of one: name, email, where they work and their password.
// isMe: the person who looks keeps their place, so that they cannot leave themselves out. onSaved(message).
import { useState } from "react";
import { saveEmployee } from "../../services/adminPeopleService";
import { getRoleOptions } from "../../utils/adminTeamView";
import { getAdminPasswordPolicyError } from "../../utils/employeeFormValidation";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import TextField from "../workbench/TextField";
import PillField from "./PillField";

export default function EmployeeWindow({ person, isMe = false, onSaved, onClose }) {
  const [form, setForm] = useState({ name: person?.name || "", email: person?.email || "", role: person?.role || "", password: "" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const change = (key) => (value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setProblem("");
  };
  const isComplete = form.name.trim() && form.email.trim() && form.role && (person || form.password);
  const isSame = person && !form.password && form.name.trim() === (person.name || "") && form.email.trim() === (person.email || "") && form.role === person.role;

  const save = async (event) => {
    event.preventDefault();
    const refused = form.password && getAdminPasswordPolicyError(form.password);
    if (refused) {
      setProblem(refused);
      return;
    }
    setBusy(true);
    const { error } = await saveEmployee(person?.id || null, form);
    if (error) setProblem(error.message);
    else await onSaved(person ? "Cambios guardados" : `${form.name.trim()} ya puede entrar`);
    setBusy(false);
  };

  return (
    <BoardWindow
      title={person ? "Editar empleado" : "Agregar empleado"}
      busy={busy}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="submit" form="ad-employee" className="bw-button" disabled={busy || !isComplete || isSame}>{busy ? "Guardando…" : person ? "Guardar cambios" : "Agregar empleado"}</button>
        </div>
      )}
    >
      <form id="ad-employee" className="bw-form" noValidate onSubmit={save}>
        <TextField label="Nombre" value={form.name} disabled={busy} onChange={change("name")} />
        <TextField label="Correo" type="email" placeholder="Con este correo entra al sistema" value={form.email} disabled={busy} onChange={change("email")} />
        {!isMe && <PillField label="¿Dónde trabaja?" options={getRoleOptions(person?.role)} value={form.role} disabled={busy} onChange={change("role")} />}
        {/* It is written in sight: whoever creates it gives it to the employee. */}
        <TextField label={person ? "Contraseña nueva" : "Contraseña"} autoComplete="new-password" placeholder={person ? "Vacía si sigue igual" : "Más de 12 letras o números"} value={form.password} disabled={busy} onChange={change("password")} />
        {problem && <BoardNote>{problem}</BoardNote>}
      </form>
    </BoardWindow>
  );
}
