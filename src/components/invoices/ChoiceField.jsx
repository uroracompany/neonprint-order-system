// A question with two or three answers joined as one switch. `options`: [{ value, label }].
import { useId } from "react";

export default function ChoiceField({ label, value, options, disabled = false, onChange }) {
  const labelId = useId();
  return (
    <div className="bw-field">
      <span className="bw-label" id={labelId}>{label}</span>
      <div className="bw-segments iv-segments" role="group" aria-labelledby={labelId}>
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={value === option.value} disabled={disabled} onClick={() => onChange(option.value)}>{option.label}</button>
        ))}
      </div>
    </div>
  );
}
