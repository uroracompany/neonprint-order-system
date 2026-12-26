// A question with two or three answers joined as one switch, as wide as the field. `options`: the ones of Segments.
import Segments from "./Segments";

export default function ChoiceField({ label, value, options, disabled = false, onChange }) {
  return (
    <div className="bw-field">
      <span className="bw-label" aria-hidden="true">{label}</span>
      <Segments label={label} options={options} value={value} disabled={disabled} className="bw-segments--wide" onChange={onChange} />
    </div>
  );
}
