// Two amounts of each month side by side, such as what was billed and what was collected. Pressing a month chooses it.
// - columns: [{ key, label, name, values: [one, other] }], `name` for the box that shows its amounts.
// - names: how the two amounts are called. coming: the labels of the months that have not arrived, drawn empty.
// - format, formatScale: how an amount is written in the box and in the scale.
import { getScale } from "../../utils/businessSummaryView";
import "./charts.css";

export function MonthColumnsKey({ names }) {
  return <p className="cg-key">{names.map((name, index) => <span key={name}><i className={`cg-tone-${index}`} />{name}</span>)}</p>;
}

export default function MonthColumns({ columns, names, coming = [], selected, onSelect, format, formatScale = format }) {
  const lines = getScale(Math.max(...columns.flatMap((column) => column.values)));
  const top = lines.at(-1);
  const heightOf = (value) => `${(value / top) * 100}%`;
  return (
    <div className="cg-months">
      <div className="cg-months__scale" aria-hidden="true">
        {lines.map((line) => <span key={line} style={{ bottom: heightOf(line) }}>{formatScale(line)}</span>)}
      </div>
      <div className="cg-months__columns">
        {columns.map((column, position) => (
          <button
            key={column.key}
            type="button"
            aria-pressed={column.key === selected}
            aria-label={`${column.name}: ${names.map((name, index) => `${name.toLowerCase()} ${format(column.values[index])}`).join(", ")}`}
            onClick={() => onSelect(column.key)}
          >
            <span className="cg-months__bars">
              {column.values.map((value, index) => <i key={names[index]} className={`cg-tone-${index}`} style={{ height: heightOf(value), "--cg-turn": position }} />)}
              <span className="cg-tip" style={{ bottom: `calc(${heightOf(Math.max(...column.values))} + 10px)` }}>
                <b>{column.name}</b>
                {names.map((name, index) => <span key={name}><i className={`cg-tone-${index}`} />{format(column.values[index])}</span>)}
              </span>
            </span>
            <span className="cg-months__label">{column.label}</span>
          </button>
        ))}
        {coming.map((label) => (
          <span key={label} className="cg-months__coming" aria-hidden="true">
            <span className="cg-months__bars"><i /><i /></span>
            <span className="cg-months__label">{label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
