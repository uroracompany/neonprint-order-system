// A line of text with its name. `invalid`: what is written cannot be used. The rest is for the input.
import { useId } from "react";

export default function TextField({ label, invalid = false, onChange, ...input }) {
  const id = useId();
  return (
    <div className="bw-field">
      <label className="bw-label" htmlFor={id}>{label}</label>
      <input id={id} className="bw-input" autoComplete="off" aria-invalid={invalid || undefined} onChange={(event) => onChange(event.target.value)} {...input} />
    </div>
  );
}
