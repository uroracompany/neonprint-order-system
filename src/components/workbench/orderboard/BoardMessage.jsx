// What takes the place of a list with nothing to show: { icon, tone, title, text, actions: [{ label, onClick }] }.
// The common ones are in boardMessages.js.
import BoardIcon from "./BoardIcon";

export default function BoardMessage({ icon, tone, title, text, actions = [] }) {
  return (
    <section className="ob-message" role="status">
      <span className="ob-message__icon" data-tone={tone}><BoardIcon name={icon} size={34} strokeWidth={2} /></span>
      <h2>{title}</h2>
      <p>{text}</p>
      <div>
        {actions.map((action, index) => (
          <button key={action.label} type="button" className={index ? "ob-message__secondary" : "ob-primary"} onClick={action.onClick}>{action.label}</button>
        ))}
      </div>
    </section>
  );
}
