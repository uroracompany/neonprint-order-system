// Takes the place of the buttons of a window that would lose what was filled in.
export default function LeaveQuestion({ question, stayLabel, onLeave, onStay }) {
  return (
    <div className="sw-leave" role="alert">
      <b>{question}</b>
      <div className="sw-buttons">
        <button type="button" className="sw-button sw-button--ghost" onClick={onLeave}>Salir</button>
        <button type="button" className="sw-button" onClick={onStay}>{stayLabel}</button>
      </div>
    </div>
  );
}
