// A whole divided in a few parts, as a ring with its parts below. Not for more than five: those are read better in bars.
// parts: [{ key, name, value, text }], in the order they are drawn. center: { value, label }, what is read first.
import "./charts.css";

// The length of the ring is 100, so that each part is as long as its percent.
const RADIUS = 100 / (2 * Math.PI);
const GAP = 1;

export default function RingChart({ parts, center }) {
  const total = parts.reduce((sum, { value }) => sum + value, 0) || 1;
  const drawn = parts.filter(({ value }) => value > 0);
  const gap = drawn.length > 1 ? GAP : 0;
  return (
    <div className="cg-ring">
      <div className="cg-ring__whole">
        <svg viewBox="0 0 38 38" aria-hidden="true">
          {parts.map(({ key, value }, index) => {
            const start = parts.slice(0, index).reduce((sum, part) => sum + part.value, 0);
            return value > 0 && <circle key={key} data-cg-part={index} cx="19" cy="19" r={RADIUS} strokeDasharray={`${Math.max(0.6, (value / total) * 100 - gap)} 100`} strokeDashoffset={-(start / total) * 100} />;
          })}
        </svg>
        <p><strong>{center.value}</strong>{center.label}</p>
      </div>
      <ul>
        {parts.map(({ key, name, text }, index) => <li key={key}><i data-cg-part={index} aria-hidden="true" /><span>{name}</span><b>{text}</b></li>)}
      </ul>
    </div>
  );
}
