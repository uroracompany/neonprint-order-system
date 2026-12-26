// "Gastos del mes": what the owner pays each month, so that Analítica can tell what is left. costs: the last ones, or null.
// onSaved(): they are saved, from this month on.
import { useRef, useState } from "react";
import { saveBusinessCosts } from "../../services/adminBusinessService";
import { formatAmount, formatMoney, parseMoney } from "../../utils/money";
import { toUserMessage } from "../../utils/userFacingError";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";

const FIELDS = [["payroll", "Nómina"], ["rent", "Local"], ["power", "Luz e internet"], ["other", "Otros fijos"]];
const HIGHEST_SHARE = 94;

export default function CostsWindow({ costs, onSaved, onClose }) {
  const firstRef = useRef(null);
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(FIELDS.map(([key]) => [key, formatAmount(costs?.[key])])),
    share: costs ? String(Math.round(costs.materials_share * 100)) : "",
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // null: what is written is not an amount.
  const amounts = Object.fromEntries(FIELDS.map(([key]) => [key, parseMoney(form[key])]));
  const fixed = Object.values(amounts).reduce((total, amount) => total + (amount || 0), 0);
  const isReady = fixed > 0 && !Object.values(amounts).includes(null) && /^\d{1,2}$/.test(form.share.trim()) && Number(form.share) <= HIGHEST_SHARE;

  const write = (key) => (event) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!isReady || saving) return;
    setSaving(true);
    const { error: saveError } = await saveBusinessCosts({ ...amounts, materialsShare: Number(form.share) / 100 });
    if (!saveError) {
      await onSaved();
      return;
    }
    setSaving(false);
    setError(toUserMessage(saveError, "No se pudieron guardar los gastos. Inténtalo otra vez.", { context: "CostsWindow" }).message);
  };
  const field = { className: "bw-input", autoComplete: "off", placeholder: "RD$", disabled: saving };

  return (
    <BoardWindow title="Gastos del mes" onClose={onClose} busy={saving} initialFocusRef={firstRef}>
      <form className="bw-form" onSubmit={submit}>
        <div className="an-costs">
          {FIELDS.map(([key, label], index) => (
            <label key={key} className="bw-field">
              <span className="bw-label">{label}</span>
              <input {...field} ref={index ? undefined : firstRef} inputMode="decimal" value={form[key]} onChange={write(key)} />
            </label>
          ))}
        </div>
        <label className="bw-field">
          <span className="bw-label">De cada RD$ 100 vendidos, ¿cuánto se va en materiales?</span>
          <input {...field} inputMode="numeric" value={form.share} onChange={write("share")} />
        </label>
        <p className="an-costs__total"><span>Gastos fijos</span><b>{formatMoney(fixed)}</b></p>
        {error && <BoardNote>{error}</BoardNote>}
        <div className="bw-buttons bw-buttons--end"><button type="submit" className="bw-button" disabled={saving || !isReady}>{saving ? "Guardando…" : "Guardar gastos"}</button></div>
      </form>
    </BoardWindow>
  );
}
