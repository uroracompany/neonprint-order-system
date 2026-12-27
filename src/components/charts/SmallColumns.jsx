// A column for each week or month, with its number over it. `items`: [{ key, value, text, label, isNow }].
// - marks: which numbers are always in sight, "all" or only the highest and the one of now; the others show with the mouse.
// - label: what the whole chart says, for screen readers.
import "./charts.css";

export default function SmallColumns({ items, label, marks = "all" }) {
  const highest = Math.max(...items.map((item) => item.value), 1);
  const isMarked = ({ value, isNow }) => marks === "all" || (value > 0 && (isNow || value === highest));
  return (
    <div className={`cg-small${marks === "all" ? "" : " cg-small--quiet"}`} role="img" aria-label={label}>
      {items.map((item, position) => (
        <span key={item.key} className={item.isNow ? "is-now" : undefined}>
          <span className="cg-small__space">
            <i style={{ height: `${(item.value / highest) * 100}%`, "--cg-turn": position }}>
              <b className={isMarked(item) ? undefined : "is-hidden"}>{item.text ?? item.value}</b>
            </i>
          </span>
          {item.label && <small>{item.label}</small>}
        </span>
      ))}
    </div>
  );
}
