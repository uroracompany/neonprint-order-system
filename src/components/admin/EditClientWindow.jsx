// "Editar cliente": all that is known of them. `client`: the row of the database. onSaved(client).
import { useState } from "react";
import { updateClient } from "../../services/adminPeopleService";
import { validateClientForm } from "../../utils/clients";
import { toUserMessage } from "../../utils/userFacingError";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import TextField from "../workbench/TextField";

const FIELDS = [
  { key: "name", label: "Nombre" },
  { key: "phone", label: "Teléfono", type: "tel" },
  { key: "email", label: "Correo", type: "email", placeholder: "Si lo tiene" },
  { key: "address", label: "Dirección", placeholder: "Si la tiene" },
];

export default function EditClientWindow({ client, onSaved, onClose }) {
  const [form, setForm] = useState(() => ({ name: "", phone: "", email: "", address: "", notes: "", ...Object.fromEntries(Object.entries(client).filter(([, value]) => value !== null)) }));
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const isSame = [...FIELDS.map(({ key }) => key), "notes"].every((key) => form[key].trim() === String(client[key] || "").trim());
  const change = (key) => (value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors({});
    setProblem("");
  };

  const save = async (event) => {
    event.preventDefault();
    const { payload, errors: found } = validateClientForm(form);
    setErrors(found);
    setProblem(Object.values(found).find(Boolean) || "");
    if (Object.keys(found).length) return;
    setSaving(true);
    const { data, error } = await updateClient(client.id, payload);
    setSaving(false);
    if (error) setProblem(error.code ? toUserMessage(error, "No se pudo guardar el cliente.", { context: "EditClientWindow" }).message : error.message);
    else onSaved(data);
  };

  return (
    <BoardWindow title="Editar cliente" busy={saving} closeOnBackdrop={isSame} onClose={onClose}>
      <form className="bw-form" noValidate onSubmit={save}>
        {FIELDS.map(({ key, ...field }) => <TextField key={key} {...field} value={form[key]} invalid={Boolean(errors[key])} disabled={saving} onChange={change(key)} />)}
        <label className="bw-field">
          <span className="bw-label">Notas</span>
          <textarea className="bw-input bw-textarea" rows={2} placeholder="Lo que conviene recordar" value={form.notes} disabled={saving} onChange={(event) => change("notes")(event.target.value)} />
        </label>
        {problem && <BoardNote>{problem}</BoardNote>}
        <button type="submit" className="bw-button" disabled={saving || isSame}>{saving ? "Guardando…" : "Guardar cambios"}</button>
      </form>
    </BoardWindow>
  );
}
