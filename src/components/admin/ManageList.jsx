// What Administración does with an order that is not the work of any role: move it, block it, archive it or cancel it. In its
// window, over an order that is being worked, and in the page of one that nobody works. `actions`: getAdminActions.
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./Admin.css";

export default function ManageList({ actions, failed, busy, onRetry, onAction }) {
  if (failed) return <BoardNote action={{ label: "Reintentar", onClick: onRetry }}>No se pudo leer lo que puedes hacer con esta orden.</BoardNote>;
  if (!actions.length) return <p className="bw-muted" role="status">Cargando…</p>;
  return (
    <ul className="ad-actions">
      {actions.map((action) => (
        <li key={action.key}>
          <button type="button" className={action.danger ? "is-danger" : undefined} disabled={busy || action.disabled} onClick={() => onAction(action)}>
            <i><BoardIcon name={action.icon} /></i>
            <span><b>{action.label}</b><small>{action.hint}</small></span>
            <BoardIcon name="next" size={16} strokeWidth={2.6} />
          </button>
        </li>
      ))}
    </ul>
  );
}
