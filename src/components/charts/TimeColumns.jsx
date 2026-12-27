// One column for each day, week or month, of one part or of several on top of each other.
// - items: [{ key, label, name, isNow, isComing, parts: [{ name, tone, value }] }], `name` for the box that shows its amounts.
// - limit: a line across, such as how much is needed. format, formatScale: how a number is written in the box and in the scale.
import { formatThousands, getScale } from "../../utils/businessSummaryView";
import "./charts.css";

const totalOf = (item) => item.parts.reduce((total, part) => total + part.value, 0);
const MANY = 8;
// From here on only one name out of three fits.
const TOO_MANY = 16;

export default function TimeColumns({ label, items, limit = 0, format, formatScale = formatThousands }) {
  const lines = getScale(Math.max(...items.map(totalOf), limit), 4);
  const heightOf = (value) => `${(value / lines.at(-1)) * 100}%`;
  const isTight = items.length > TOO_MANY;
  const now = items.findIndex((item) => item.isNow);
  const hasName = (position) => !isTight || position === now || (position % 3 === 0 && (now < 0 || Math.abs(position - now) > 1));
  const sideOf = (position) => (position < items.length / 4 ? "is-first" : position >= items.length * 0.75 ? "is-last" : undefined);
  return (
    <div className={`cg-months cg-columns${isTight ? " is-tight" : items.length > MANY ? " is-many" : ""}`} role="group" aria-label={label}>
      <div className="cg-months__scale" aria-hidden="true">
        {lines.map((line) => <span key={line} style={{ bottom: heightOf(line) }}>{formatScale(line)}</span>)}
      </div>
      {limit > 0 && <div className="cg-columns__limit" aria-hidden="true"><i style={{ bottom: heightOf(limit) }} /></div>}
      <div className="cg-months__columns">
        {items.map((item, position) => (
          <button key={item.key} type="button" className={sideOf(position)} disabled={item.isComing} aria-label={`${item.name}: ${item.parts.map((part) => `${part.name.toLowerCase()} ${format(part.value)}`).join(", ")}`}>
            <span className="cg-months__bars">
              <span className="cg-stack" style={{ height: heightOf(totalOf(item)), "--cg-turn": Math.min(position, 14) }}>
                {item.parts.map((part) => part.value > 0 && <i key={part.name} data-cg-tone={part.tone} style={{ flex: part.value }} />)}
              </span>
              <span className="cg-tip" style={{ bottom: `min(calc(${heightOf(totalOf(item))} + 10px), 74%)` }}>
                <b>{item.name}</b>
                {item.parts.map((part) => <span key={part.name}><i data-cg-tone={part.tone} />{part.name} {format(part.value)}</span>)}
              </span>
            </span>
            <span className={`cg-months__label${item.isNow ? " is-now" : ""}`}>{hasName(position) && item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
