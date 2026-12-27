// Header of a screen built with the order board: brand, the section's own buttons and the common tools.
// - person and dateLabel go under the title; a phone shows only the person.
// - actions: [{ label, icon, onClick, primary, active }], icons from BoardIcon. `active` is for buttons that change what the
//   screen shows: it says which one is on.
// - finder: a search that is always in sight, between the name and the buttons.
// - notifications: the bell, already configured; its window takes the look of the board (BoardNotifications.css).
// The page gives its width and side margins through `className`, so that it lines up with the board.
import Logo from "../../../assets/images/logo-neonprint.jpg";
import BoardIcon from "./BoardIcon";
import "./BoardHeader.css";
import "./BoardNotifications.css";

export default function BoardHeader({ title, person, dateLabel, finder = null, actions = [], onRefresh, notifications = null, onLogout, className = "" }) {
  return (
    <header className={`ob-header ${className}`.trimEnd()}>
      <img className="ob-header__logo" src={Logo} alt="Logo NeonPrint" />
      <div className="ob-header__brand">
        <h1>{title}</h1>
        <p>{person}<span className="ob-header__date"> · {dateLabel}</span></p>
      </div>
      {finder}
      {actions.length > 0 && (
        <div className="ob-header__actions">
          {actions.map(({ label, icon, onClick, primary = false, active }) => (
            <button key={label} type="button" className={`ob-header__action${primary ? " is-primary" : ""}`} aria-label={label} title={label} aria-pressed={active} onClick={onClick}>
              <span className="ob-header__icon"><BoardIcon name={icon} strokeWidth={primary ? 2.6 : 2} /></span>
              <span className="ob-header__label">{label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="ob-header__tools">
        {onRefresh && (
          <button type="button" className="ob-header__tool" aria-label="Recargar" title="Recargar" onClick={onRefresh}>
            <BoardIcon name="refresh" strokeWidth={2} />
          </button>
        )}
        {notifications}
        {onLogout && (
          <button type="button" className="ob-header__tool" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={onLogout}>
            <BoardIcon name="logout" strokeWidth={2} />
          </button>
        )}
      </div>
    </header>
  );
}
