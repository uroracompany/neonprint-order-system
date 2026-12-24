// A question before an action that matters: what happens and two answers. `danger` is for what cannot be undone. Mount it
// to open it; it stays open until the page closes it.
import BoardWindow from "./BoardWindow";

export default function ConfirmWindow({
  title,
  hint,
  confirmLabel,
  busyLabel,
  cancelLabel = "Volver",
  danger = false,
  busy = false,
  onConfirm,
  onClose,
  children,
}) {
  return (
    <BoardWindow
      title={title}
      onTop
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>{cancelLabel}</button>
          <button type="button" className={`bw-button${danger ? " bw-button--danger" : ""}`} disabled={busy} onClick={onConfirm}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      )}
    >
      {children}
      {hint && <p className="bw-hint">{hint}</p>}
    </BoardWindow>
  );
}
