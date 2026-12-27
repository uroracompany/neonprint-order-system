// The one dark card of the page: what the order needs now and the button that takes it to the next step. On a phone the
// button stays at the bottom of the screen.
// - summary: { eyebrow, title, detail }, from the presenter of the section. `problem`: why its button did not work, said beside it.
// - primary: { label, busyLabel, disabled, reason }, as in OrderPage.
// - steps: [{ key, label, done, current }], the way it goes, when it is worked one step at a time.
// - facts: [{ label, value, late }], under what it needs. `delivery`: the one of an order.
// - checks: [{ key, label, done, state }], what is needed one by one; `onCheck(key)`, if there is one, leads to its part.
import BoardNote from "../BoardNote";
import BoardIcon from "../orderboard/BoardIcon";

const getDelivery = (delivery) => [{ label: "Entrega", value: delivery.longLabel, late: delivery.late }];

function Check({ check, onCheck }) {
  const className = `op-check${check.done ? " is-done" : ""}`;
  const content = (
    <>
      <i>{check.done && <BoardIcon name="check" size={12} strokeWidth={4} />}</i>
      <span>{check.label}</span>
      <small>{check.state}</small>
    </>
  );
  return onCheck ? <button type="button" className={className} onClick={() => onCheck(check.key)}>{content}</button> : <div className={className}>{content}</div>;
}

export default function OrderSummary({ summary, checks = [], onCheck, steps = [], delivery, facts = getDelivery(delivery), primary = null, onPrimary, busy = false }) {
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
              <Check check={check} onCheck={onCheck} />
            </li>
          ))}
        </ul>
      )}
      {steps.length > 0 && (
        <ol>
          {steps.map((step) => (
            <li key={step.key} className={step.current ? "is-current" : step.done ? "is-done" : undefined} aria-current={step.current ? "step" : undefined}>
              <i>{step.done && <BoardIcon name="check" size={12} strokeWidth={4} />}</i>
              <span>{step.label}</span>
            </li>
          ))}
        </ol>
      )}
      {facts.map((fact) => (
        <div key={fact.label} className="op-tile">
          <small>{fact.label}</small>
          <b className={fact.late ? "op-tag is-alert" : undefined}>{fact.value}</b>
        </div>
      ))}
      {primary && (
        <div className="op-main">
          {summary.problem && <BoardNote>{summary.problem}</BoardNote>}
          <button type="button" disabled={busy || primary.disabled} title={primary.reason || undefined} onClick={() => onPrimary(primary)}>{(busy && primary.busyLabel) || primary.label}</button>
        </div>
      )}
    </section>
  );
}
