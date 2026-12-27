// Asks for a reason before cancelling an order or sending it back. The common reasons fill the text, which can still be
// edited. Mount it to open it. `onConfirm` receives the text; the window stays open until the page closes it, so nothing
// written is lost if it fails.
import { useId, useState } from "react";
import OrderSummaryRow from "../../orders/OrderSummaryRow";
import BoardWindow from "../BoardWindow";
import "./OrderForms.css";

export default function ReasonWindow({
  order,
  title,
  question,
  reasons = [],
  placeholder = "Escribe el motivo",
  minLength = 1,
  // Another thing that goes with the text, under it. onPaste: what is pasted while writing.
  extra = null,
  onPaste,
  // What happens next, at the end.
  hint,
  confirmLabel,
  busyLabel,
  cancelLabel = "Volver",
  danger = false,
  stage,
  onTop = false,
  // Whether what `children` asks is answered.
  isReady = true,
  busy = false,
  onClose,
  onConfirm,
  // What to know before answering, over the question.
  children,
}) {
  const [reason, setReason] = useState("");
  const labelId = useId();
  const hintId = useId();
  const written = reason.trim();
  const isShort = written.length > 0 && written.length < minLength;

  return (
    <BoardWindow
      title={title}
      stage={stage}
      onTop={onTop}
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>{cancelLabel}</button>
          <button
            type="button"
            className={`bw-button${danger ? " bw-button--danger" : ""}`}
            disabled={busy || !isReady || written.length < minLength}
            onClick={() => onConfirm(written)}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      )}
    >
      <OrderSummaryRow order={order} />
      {children}
      <div className="bw-field">
        <span className="bw-label" id={labelId}>{question}</span>
        <div className="of-reasons" role="group" aria-labelledby={labelId}>
          {reasons.map((label) => (
            <button key={label} type="button" className="bw-pill" aria-pressed={reason === label} disabled={busy} onClick={() => setReason(label)}>
              {label}
            </button>
          ))}
        </div>
        <textarea
          className="bw-input bw-textarea"
          aria-labelledby={labelId}
          aria-describedby={isShort ? hintId : undefined}
          placeholder={placeholder}
          value={reason}
          disabled={busy}
          onChange={(event) => setReason(event.target.value)}
          onPaste={onPaste}
        />
        {isShort && <small id={hintId} className="bw-muted">Escribe al menos {minLength} caracteres.</small>}
        {extra}
      </div>
      {hint && <p className="bw-hint">{hint}</p>}
    </BoardWindow>
  );
}
