// Where the order is, step by step, each one with the colour of its stage. A phone shows only the circles and one line.
import { getOrderSteps } from "../../../utils/orderStage";
import BoardIcon from "./BoardIcon";
import "./OrderTracker.css";

export default function OrderTracker({ order, returned = false }) {
  const { steps, current } = getOrderSteps(order);
  if (current < 0) return null;
  const labelOf = (step, index) => (returned && index === current ? "Devuelta" : step.label);

  return (
    <div className="ot">
      <ol aria-label="Seguimiento de la orden" style={{ "--ot-steps": steps.length }}>
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li
              key={step.key}
              className={`${done ? "is-done" : ""}${active ? "is-current" : ""}${active && returned ? " is-returned" : ""}`}
              data-stage={done || active ? step.stage : undefined}
              aria-current={active ? "step" : undefined}
            >
              {index > 0 && <span className="ot__line" data-stage={index <= current ? steps[index - 1].stage : undefined} />}
              <i>{done ? <BoardIcon name="check" size={15} strokeWidth={3.4} /> : index + 1}</i>
              <b>{labelOf(step, index)}</b>
            </li>
          );
        })}
      </ol>
      <p aria-hidden="true">Paso {current + 1} de {steps.length} · <b>{labelOf(steps[current], current)}</b></p>
    </div>
  );
}
