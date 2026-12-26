// Where a chart will be when there are enough days to draw it. known, needs: how many there are and how many it takes. text: what it will tell.
import { countOf } from "../../utils/businessSummaryView";

export default function NotYet({ known, needs, text }) {
  const days = Math.min(known, needs - 1);
  return (
    <div className="an-wait">
      <p><b>{text}</b> {needs - days === 1 ? "Falta" : "Faltan"} {countOf(needs - days, "día")}.</p>
      <span aria-hidden="true"><i style={{ width: `${(days / needs) * 100}%` }} /></span>
      <small>{days} de {needs} días guardados</small>
    </div>
  );
}
