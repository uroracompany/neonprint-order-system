// Counters on top of a list. Each one filters it; pressing it again removes the filter.
// stats: [{ id, label, hint, value, icon, tone }]
import { useRises } from "../../../hooks/useRises";
import BoardIcon from "./BoardIcon";
import "./OrderBoard.css";

// A counter that goes up says so: its number rises and its icon gives off a ring.
function StatContent({ stat, busy }) {
  const rises = useRises(busy ? null : stat.value);
  const mark = rises ? " is-up" : "";
  return (
    <>
      <span key={`icon-${rises}`} className={`ob-stat__icon${mark}`} data-tone={stat.tone}><BoardIcon name={stat.icon} size={21} strokeWidth={2} /></span>
      <span className="ob-stat__copy">
        <strong>{busy ? <span className="ob-skeleton" /> : <span key={rises} className={mark.trim() || undefined}>{stat.value}</span>}</strong>
        <span>{stat.label}</span>
        <small>{stat.hint}</small>
      </span>
    </>
  );
}

export default function StatFilters({ stats, active, onToggle, busy = false, label = "Resumen: toca un número para ver esas órdenes" }) {
  return (
    <section className="ob-stats" aria-label={label} aria-busy={busy}>
      {stats.map((stat) => (
        <button
          key={stat.id}
          type="button"
          className="ob-stat"
          aria-pressed={active === stat.id}
          onClick={() => onToggle(stat.id)}
        >
          <StatContent stat={stat} busy={busy} />
        </button>
      ))}
    </section>
  );
}
