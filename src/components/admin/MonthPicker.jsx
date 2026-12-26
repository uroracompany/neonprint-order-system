// "‹ Diciembre 2026 ›": the month whose numbers are in sight. `title` empty: it is loading. label: "Periodo" when it is not always a month.
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./Admin.css";

export default function MonthPicker({ label = "Mes", title, canGoBack, canGoOn, onMove }) {
  return (
    <div className="ad-month" role="group" aria-label={label}>
      <button type="button" aria-label={`${label} anterior`} disabled={!canGoBack} onClick={() => onMove(-1)}><BoardIcon name="previous" size={17} strokeWidth={2.6} /></button>
      <b aria-live="polite">{title}</b>
      <button type="button" aria-label={`${label} siguiente`} disabled={!canGoOn} onClick={() => onMove(1)}><BoardIcon name="next" size={17} strokeWidth={2.6} /></button>
    </div>
  );
}
