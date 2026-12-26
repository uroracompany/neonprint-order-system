// Takes the place of the buttons of a window that would lose what was filled in.
import "./OrderForms.css";

export default function LeaveQuestion({ question, stayLabel, onLeave, onStay }) {
  return (
    <div className="of-leave" role="alert">
      <b>{question}</b>
      <div className="bw-buttons">
        <button type="button" className="bw-button bw-button--ghost" onClick={onLeave}>Salir</button>
        <button type="button" className="bw-button" onClick={onStay}>{stayLabel}</button>
      </div>
    </div>
  );
}
