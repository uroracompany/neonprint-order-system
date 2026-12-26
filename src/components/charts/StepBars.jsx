// How an amount becomes another one, step by step: what was sold, less the materials, less the costs, is what is left.
// - rows: [{ key, name, note, value, kind }]. kind: "start", "less", "more" or "end". format: how an amount is written.
import "./charts.css";

const TONES = { start: "blue", less: "grey", more: "pale", end: "navy" };
const SIGNS = { less: "− ", more: "+ " };

function place(rows) {
  let running = 0;
  return rows.map((row) => {
    const isWhole = !SIGNS[row.kind];
    const before = isWhole ? 0 : running;
    running = isWhole ? row.value : running + (row.kind === "less" ? -row.value : row.value);
    return { ...row, from: Math.min(before, running), to: Math.max(before, running) };
  });
}

export default function StepBars({ rows, format }) {
  const placed = place(rows);
  const low = Math.min(0, ...placed.map((row) => row.from));
  const size = Math.max(...placed.map((row) => row.to)) - low || 1;
  const part = (value) => `${(value / size) * 100}%`;
  return (
    <ul className="cg-steps">
      {placed.map(({ key, name, note, value, kind, from, to }) => (
        <li key={key} className={kind === "end" ? "is-end" : undefined}>
          <span>{name}{note && <small>{note}</small>}</span>
          <span className="cg-steps__track" aria-hidden="true"><i data-cg-tone={kind === "end" && value < 0 ? "red" : TONES[kind]} style={{ left: part(from - low), width: `max(3px, ${part(to - from)})` }} /></span>
          <b>{SIGNS[kind]}{format(Math.abs(value))}</b>
        </li>
      ))}
    </ul>
  );
}
