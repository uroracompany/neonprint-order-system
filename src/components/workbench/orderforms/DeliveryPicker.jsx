// The delivery day of an order: today, tomorrow, any other day, or still to be decided.
import { useId } from "react";
import { getMinimumDeliveryDate } from "../../../utils/deliveryDate";
import "./OrderForms.css";

const nextDay = (dayKey) => new Date(Date.parse(`${dayKey}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

export default function DeliveryPicker({ value, onChange, disabled = false, allowsUndecided = true, startRef }) {
  const labelId = useId();
  const today = getMinimumDeliveryDate();
  const quickDates = [["Hoy", today], ["Mañana", nextDay(today)], ...(allowsUndecided ? [["Por definir", ""]] : [])];
  const isCustomDate = Boolean(value) && !quickDates.some(([, day]) => day === value);
  return (
    <div className="bw-field">
      <span className="bw-label" id={labelId}>Entrega</span>
      <div className="of-dates" role="group" aria-labelledby={labelId}>
        {quickDates.map(([label, day], index) => (
          <button key={label} ref={index ? undefined : startRef} type="button" className="bw-pill" aria-pressed={value === day} disabled={disabled} onClick={() => onChange(day)}>{label}</button>
        ))}
        <input
          className={`bw-input${isCustomDate ? " is-chosen" : ""}`}
          type="date"
          aria-label="Fecha de entrega"
          min={today}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
