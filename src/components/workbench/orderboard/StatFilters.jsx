// Counters on top of a list. Each one filters it; pressing it again removes the filter.
// stats: [{ id, label, hint, value, icon, tone }]
import BoardIcon from "./BoardIcon";
import "./OrderBoard.css";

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
          <span className="ob-stat__icon" data-tone={stat.tone}><BoardIcon name={stat.icon} size={21} strokeWidth={2} /></span>
          <span className="ob-stat__copy">
            <strong>{busy ? <span className="ob-skeleton" /> : stat.value}</strong>
            <span>{stat.label}</span>
            <small>{stat.hint}</small>
          </span>
        </button>
      ))}
    </section>
  );
}
