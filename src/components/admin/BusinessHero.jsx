// The first thing the owner sees: what was billed in the month and how it goes against the goal. `hero`: presentBusiness().hero.
// - hasMoney: there is some invoice. onGoal opens the goal; onStart leads to where the invoices are turned on.
import { formatMoney } from "../../utils/money";
import { formatPercent } from "../../utils/businessSummaryView";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ChangeNote from "./ChangeNote";

export default function BusinessHero({ hero, hasMoney, onGoal, onStart }) {
  const { title, amount, comparison, goal, share, text, canChangeGoal } = hero;
  return (
    <section className="ah-hero" aria-label={title}>
      <div>
        <p>{title}</p>
        <strong>{amount}</strong>
        <ChangeNote note={hasMoney ? comparison : { change: null, text: "Todavía no hay facturas" }} />
      </div>
      <div>
        {goal > 0 && (
          <>
            <p className="ah-hero__goal"><span>Meta <b>{formatMoney(goal)}</b></span><b>{formatPercent(share)}</b></p>
            <span className="ah-hero__bar" aria-hidden="true"><i style={{ width: `${Math.min(100, share * 100)}%` }} /></span>
          </>
        )}
        <p className="ah-hero__text">{hasMoney ? text : "El dinero empieza a contar con la primera factura que llegue a Control de caja."}</p>
      </div>
      {!hasMoney && <button type="button" onClick={onStart}><BoardIcon name="receipt" size={17} />Ir a Facturas</button>}
      {hasMoney && canChangeGoal && <button type="button" onClick={onGoal}><BoardIcon name="goal" size={17} />{goal > 0 ? "Cambiar la meta" : "Poner la meta del mes"}</button>}
    </section>
  );
}
