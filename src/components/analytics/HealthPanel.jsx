// The state of the company in one sentence and six signs. health: { title, signs }, from getHealth. period: its title.
// onPart(part): where the numbers of a sign are.
import BoardIcon from "../workbench/orderboard/BoardIcon";

const STATES = { good: { label: "Va bien", icon: "check" }, care: { label: "Cuidar", icon: "alert" }, bad: { label: "Atender", icon: "alert" } };

export default function HealthPanel({ health, period, onPart }) {
  return (
    <section className="an-health" aria-label="Estado de la empresa">
      <header>
        <p>Estado de la empresa, {period.toLowerCase()}</p>
        <h2>{health.title}</h2>
      </header>
      <ul>
        {health.signs.map(({ key, go, name, value, text, state }) => (
          <li key={key}>
            <button type="button" onClick={() => onPart(go)}>
              <span>{name}</span>
              <strong style={{ "--an-length": value.length }}>{value}</strong>
              <small>{text}</small>
              {state ? <em className={`is-${state}`}><BoardIcon name={STATES[state].icon} size={14} strokeWidth={3} />{STATES[state].label}</em> : <em>Aún sin comparar</em>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
