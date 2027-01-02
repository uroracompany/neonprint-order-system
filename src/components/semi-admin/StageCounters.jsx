// How many orders there are in each stage, and how many are late. Pressing one shows only those; pressing it again, all of them.
// What nobody took to Diseño is only shown while there is one: new orders start there.
// `stages`: { [id]: { total, late } }, or null while they load. `doneNote`: since when the delivered ones are counted.
import { SEMI_ADMIN_STAGES } from "../../utils/semiAdminOrderView";
import "./SemiAdmin.css";

export default function StageCounters({ stages, active, doneNote = "Hoy", onToggle }) {
  const getNote = (id) => {
    if (!stages) return "";
    const { late } = stages[id];
    if (id === "done") return doneNote;
    return late ? `${late} ${late === 1 ? "atrasada" : "atrasadas"}` : "Al día";
  };
  return (
    <section className="sa-stages" aria-label="Etapas: toca una para ver sus órdenes" aria-busy={!stages}>
      {SEMI_ADMIN_STAGES.filter(({ id }) => id !== "sales" || stages?.sales.total > 0 || active === "sales").map(({ id, label, color }) => (
        <button key={id} type="button" className="sa-stage" data-stage={color} aria-pressed={active === id} onClick={() => onToggle(id)}>
          <strong>{stages ? stages[id].total : <i className="ob-skeleton" />}</strong>
          <span>{label}</span>
          <small className={stages?.[id].late ? "is-late" : undefined}>{getNote(id)}</small>
        </button>
      ))}
    </section>
  );
}
