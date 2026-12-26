// When a client that owes something must be called, and why. It opens for tomorrow at nine. The page saves it: `onSave(draft)`
// receives { remindAt, note, visibility }, with the date as it is written in the field.
// - reminder: the one that is changed; without it a new one is made. now: the time of the server, in milliseconds.
// - visibilityOptions: [{ value, label, description }], who else sees it, when the section can choose.
import { useId, useState } from "react";
import { CREDIT_REMINDER_TIME_ZONE, getDefaultCreditReminderAt, toCreditReminderInput } from "../../utils/creditReminderTime";
import { formatPhoneForDisplay } from "../../utils/clients";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { PersonLabel } from "../workbench/PersonOption";
import "./credits.css";

const NEAR_DATES = [{ days: 1, label: "Mañana" }, { days: 3, label: "En 3 días" }, { days: 7, label: "En 7 días" }];
const NO_OPTIONS = [];

const getStart = (reminder, now) => {
  const at = reminder ? new Date(reminder.remind_at).getTime() : 0;
  return at > now ? toCreditReminderInput(at) : getDefaultCreditReminderAt(now);
};

export default function ReminderWindow({ client, reminder = null, now, visibilityOptions = NO_OPTIONS, saving = false, problem = "", onClose, onSave }) {
  const [remindAt, setRemindAt] = useState(() => getStart(reminder, now ?? Date.now()));
  const [note, setNote] = useState(reminder?.note || "");
  const [visibility, setVisibility] = useState(visibilityOptions[0]?.value);
  const formId = useId();
  const dateId = useId();
  const canSave = Boolean(remindAt && note.trim());
  const submit = (event) => {
    event.preventDefault();
    if (!saving && canSave) onSave({ remindAt, note: note.trim(), visibility });
  };

  return (
    <BoardWindow
      title={reminder ? "Cambiar recordatorio" : "Crear recordatorio"}
      stage="quote"
      busy={saving}
      // What was written is not lost with a click outside.
      closeOnBackdrop={note === (reminder?.note || "")}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={saving} onClick={onClose}>Volver</button>
          <button type="submit" form={formId} className="bw-button" disabled={saving || !canSave}>{saving ? "Guardando…" : "Guardar recordatorio"}</button>
        </div>
      )}
    >
      <form id={formId} className="bw-form" noValidate onSubmit={submit}>
        <div className="bw-chosen"><PersonLabel name={client.name || "Cliente sin nombre"} detail={formatPhoneForDisplay(client.phone)} /></div>
        <div className="bw-field">
          <label className="bw-label" htmlFor={dateId}>¿Cuándo hay que llamarlo?</label>
          <div className="cr-dates" role="group" aria-label="Fechas cercanas">
            {NEAR_DATES.map(({ days, label }) => {
              const value = getDefaultCreditReminderAt(now, days);
              return <button key={days} type="button" className="bw-pill" aria-pressed={remindAt === value} disabled={saving} onClick={() => setRemindAt(value)}>{label}</button>;
            })}
          </div>
          <input
            id={dateId}
            type="datetime-local"
            className="bw-input"
            value={remindAt}
            min={toCreditReminderInput(now) || undefined}
            disabled={saving}
            data-time-zone={CREDIT_REMINDER_TIME_ZONE}
            onChange={(event) => setRemindAt(event.target.value)}
          />
        </div>
        <label className="bw-field">
          <span className="bw-label">¿Para qué?</span>
          <textarea className="bw-input bw-textarea" rows={3} placeholder="Ej. Llamar para confirmar el pago" value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} />
        </label>
        {visibilityOptions.length > 0 && (
          <label className="bw-field">
            <span className="bw-label">¿Quién lo ve?</span>
            <span className="bw-select">
              <select className="bw-input" value={visibility} disabled={saving} onChange={(event) => setVisibility(event.target.value)}>
                {visibilityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <BoardIcon name="chevron" />
            </span>
            <span className="bw-muted">{visibilityOptions.find((option) => option.value === visibility)?.description}</span>
          </label>
        )}
        {problem && <BoardNote>{problem}</BoardNote>}
      </form>
    </BoardWindow>
  );
}
