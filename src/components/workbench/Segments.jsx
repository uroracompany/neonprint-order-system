// Joined buttons where one is chosen, as wide as their text (BoardForm.css).
// - options: [{ value, label, icon, count }]. `label` says what they are for, to screen readers.
import BoardIcon from "./orderboard/BoardIcon";
import "./BoardForm.css";

export default function Segments({ label, options, value, onChange, disabled = false, className = "" }) {
  return (
    <div className={`bw-segments ${className}`.trimEnd()} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} disabled={disabled} onClick={() => { if (option.value !== value) onChange(option.value); }}>
          {option.icon && <BoardIcon name={option.icon} size={17} />}
          {option.label}
          {option.count !== undefined && <b>{option.count}</b>}
        </button>
      ))}
    </div>
  );
}
