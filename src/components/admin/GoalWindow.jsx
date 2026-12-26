// "Meta del mes": how much the owner wants to bill in it. `business`: presentBusiness. onSaved(): the numbers have changed.
import { useRef, useState } from "react";
import { saveBusinessGoal } from "../../services/adminBusinessService";
import { getGoalOptions } from "../../utils/businessSummaryView";
import { formatAmount, parseMoney } from "../../utils/money";
import { toUserMessage } from "../../utils/userFacingError";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import PillField from "./PillField";

export default function GoalWindow({ summary, business, onSaved, onClose }) {
  const { goal } = business.hero;
  const inputRef = useRef(null);
  const [text, setText] = useState(goal ? formatAmount(goal) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const amount = parseMoney(text);

  const save = async (value) => {
    setSaving(true);
    setError("");
    const { error: saveError } = await saveBusinessGoal(business.month, value);
    if (!saveError) return onSaved(value);
    setError(toUserMessage(saveError, "No se pudo guardar la meta. Inténtalo otra vez.", { context: "GoalWindow" }).message);
    return setSaving(false);
  };
  const options = getGoalOptions(summary);
  const submit = (event) => {
    event.preventDefault();
    if (amount > 0 && !saving) void save(amount);
  };

  return (
    <BoardWindow title="Meta del mes" onClose={onClose} busy={saving} initialFocusRef={inputRef}>
      <form className="bw-form" onSubmit={submit}>
        <label className="bw-field">
          <span className="bw-label">¿Cuánto quieres facturar en {business.name}?</span>
          <input ref={inputRef} className="bw-input" inputMode="decimal" autoComplete="off" placeholder="RD$" value={text} disabled={saving} onChange={(event) => { setText(event.target.value); setError(""); }} />
        </label>
        {options.length > 0 && <PillField label="O elige una" options={options} value={amount} disabled={saving} onChange={(value) => setText(formatAmount(value))} />}
        {error && <BoardNote>{error}</BoardNote>}
        <div className="bw-buttons bw-buttons--end">
          {goal > 0 && <button type="button" className="bw-button bw-button--soft" disabled={saving} onClick={() => save(null)}>Quitar la meta</button>}
          <button type="submit" className="bw-button" disabled={saving || !(amount > 0) || amount === goal}>{saving ? "Guardando…" : "Guardar meta"}</button>
        </div>
      </form>
    </BoardWindow>
  );
}
