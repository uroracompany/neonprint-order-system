// First place of the list: a new order. `variant` is "card" or "row".
import BoardIcon from "./BoardIcon";
import "./OrderBoard.css";

export default function CreateOrder({
  onCreate,
  variant = "card",
  title = "Crea una nueva orden",
  hint = "Elige el cliente y envíala a Diseño.",
  label = "Crear orden",
}) {
  return (
    <button type="button" className={`ob-create ob-create--${variant}`} onClick={onCreate}>
      <span className="ob-create__icon"><BoardIcon name="plus" size={variant === "card" ? 28 : 22} strokeWidth={2.8} /></span>
      <span className="ob-create__copy">
        <strong>{title}</strong>
        <span>{hint}</span>
      </span>
      <span className="ob-create__action">{label}</span>
    </button>
  );
}
