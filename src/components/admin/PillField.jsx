// A question with several short answers, where one is chosen. For two or three, ChoiceField. `options`: [{ value, label }].
import { useId } from "react";
import "../workbench/orderforms/OrderForms.css";

export default function PillField({ label, options, value, disabled = false, onChange }) {
  const id = useId();
  return (
    <div className="bw-field">
      <span className="bw-label" id={id}>{label}</span>
      <div className="of-reasons" role="group" aria-labelledby={id}>
        {options.map((option) => <button key={option.value} type="button" className="bw-pill" aria-pressed={option.value === value} disabled={disabled} onClick={() => onChange(option.value)}>{option.label}</button>)}
      </div>
    </div>
  );
}
