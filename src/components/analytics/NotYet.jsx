// Where a chart will be when there is enough to draw it. known, needs: how many there are and how many it takes. text: what it will tell.
// unit: what is counted, days when it is not said: { one, many, saved }.
import { countOf } from "../../utils/businessSummaryView";

const DAYS = { one: "día", many: "días", saved: "días guardados" };

export default function NotYet({ known, needs, text, unit = DAYS }) {
  const have = Math.min(known, needs - 1);
  return (
    <div className="an-wait">
      <p><b>{text}</b> {needs - have === 1 ? "Falta" : "Faltan"} {countOf(needs - have, unit.one, unit.many)}.</p>
      <span aria-hidden="true"><i style={{ width: `${(have / needs) * 100}%` }} /></span>
      <small>{have} de {needs} {unit.saved}</small>
    </div>
  );
}
