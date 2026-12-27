// One department beside the others: what it finished, its months, three facts and who did the most. The whole card opens it.
// department: one of presentProductivity. onOpen(key).
import ChangeNote from "../admin/ChangeNote";
import SmallColumns from "../charts/SmallColumns";

export default function DepartmentCard({ department, onOpen }) {
  const { key, name, stage, unit, now, move, months, facts, best } = department;
  return (
    <article className="tm-card" data-stage={stage}>
      <h2><button type="button" onClick={() => onOpen(key)}>{name}</button></h2>
      <p className="tm-card__done"><strong>{now.done.toLocaleString("en-US")}</strong> {unit[now.done === 1 ? 0 : 1]}</p>
      <ChangeNote note={move || { change: null, text: "Sin comparación todavía" }} />
      {months.length > 1 && <SmallColumns items={months} label={`${name}: ${months.map((month) => `${month.name}, ${month.text}`).join("; ")}`} marks="some" />}
      <dl>
        {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        <div className="tm-card__best"><dt>Quién hizo más</dt><dd>{best?.name || "Nadie todavía"}</dd></div>
      </dl>
    </article>
  );
}
