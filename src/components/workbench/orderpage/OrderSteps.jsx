// Where the order is, step by step, each one with the colour of its stage: full when it was reached, only its ring before.
// On a narrow screen, a bar with the name of the step.
import { getOrderSteps } from "../../../utils/orderStage";
import BoardIcon from "../orderboard/BoardIcon";

const getState = (index, current) => {
  if (index === current) return "is-current";
  return index < current ? "is-done" : undefined;
};

export default function OrderSteps({ order }) {
  const { steps, current } = getOrderSteps(order);
  if (current < 0) return null;
  return (
    <div className="op-card op-steps">
      <p aria-hidden="true">Etapa {current + 1} de {steps.length} · <b>{steps[current].label}</b></p>
      <ol aria-label="Seguimiento de la orden">
        {steps.map((step, index) => (
          <li key={step.key} data-stage={step.stage} className={getState(index, current)} aria-current={index === current ? "step" : undefined}>
            <i>{index < current ? <BoardIcon name="check" size={13} strokeWidth={3.6} /> : index + 1}</i>
            <span>{step.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
