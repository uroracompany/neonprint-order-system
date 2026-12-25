// The one dark card of the page: what the order needs now and the button that takes it to the next step. On a phone the
// button stays at the bottom of the screen.
// - summary: { eyebrow, title, detail }, from the presenter of the section.
// - facts: [{ label, value, late }], under what it needs. `delivery`: the one of an order.
// - checks: [{ key, label, done, state }], what is needed one by one; `onCheck(key)` leads to its part.
import BoardIcon from "../orderboard/BoardIcon";

const getDelivery = (delivery) => [{ label: "Entrega", value: delivery.longLabel, late: delivery.late }];

export default function OrderSummary({ summary, checks = [], onCheck, delivery, facts = getDelivery(delivery), primary = null, onPrimary, busy = false }) {
  return (
    <section className="op-summary" aria-label="Siguiente paso">
      <div role="status">
        {summary.eyebrow && <p>{summary.eyebrow}</p>}
        <h3>{summary.title}</h3>
        {summary.detail && <p className="op-tile">{summary.detail}</p>}
      </div>
      {checks.length > 0 && (
        <ul>
          {checks.map((check) => (
            <li key={check.key}>
              <button type="button" className={check.done ? "is-done" : undefined} onClick={() => onCheck(check.key)}>
                <i>{check.done && <BoardIcon name="check" size={12} strokeWidth={4} />}</i>
                <span>{check.label}</span>
                <small>{check.state}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {facts.map((fact) => (
        <div key={fact.label} className="op-tile">
          <small>{fact.label}</small>
          <b className={fact.late ? "op-tag is-alert" : undefined}>{fact.value}</b>
        </div>
      ))}
      {primary && (
        <div className="op-main">
          <button type="button" disabled={busy || primary.disabled} title={primary.reason || undefined} onClick={() => onPrimary(primary)}>{primary.label}</button>
        </div>
      )}
    </section>
  );
}
