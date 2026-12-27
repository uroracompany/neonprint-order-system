// Notice inside a window or a list: what happened and, if it can be solved here, the button that solves it.
// `action`: { label, onClick, disabled }.
export default function BoardNote({ tone = "returned", role = "alert", action = null, children }) {
  return (
    <div className="bw-note" data-tone={tone} role={role}>
      <span>{children}</span>
      {action && <button type="button" disabled={action.disabled} onClick={action.onClick}>{action.label}</button>}
    </div>
  );
}
