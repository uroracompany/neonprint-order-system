// "Para atender hoy": what is wrong and the button that leads to it. `cards`: getCareCards.
import BoardIcon from "../workbench/orderboard/BoardIcon";

export default function CareCards({ cards, onGo }) {
  return (
    <div className="ah-care">
      {cards.map(({ key, icon, isSerious, title, text, label, go }) => (
        <article key={key} className={isSerious ? "is-serious" : undefined}>
          <i><BoardIcon name={icon} size={19} /></i>
          <h3>{title}</h3>
          <p>{text}</p>
          <button type="button" className="ob-primary" onClick={() => onGo(go)}>{label}</button>
        </article>
      ))}
    </div>
  );
}
