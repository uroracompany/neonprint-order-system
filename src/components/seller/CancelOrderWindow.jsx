// Cancels an order and asks for the reason. The common ones fill the text, which can still be edited. Mount it to open it.
// `onCancel` receives the reason; the window stays open until the page closes it, so nothing written is lost if it fails.
import { useId, useState } from "react";
import { getOrderCode } from "../../utils/orderStage";
import { SEMI_ADMIN_MIN_REASON_LENGTH } from "../../utils/sellerOrderRules";
import BoardWindow from "../workbench/BoardWindow";
import { PersonLabel } from "../workbench/PersonOption";
import "./SellerWindows.css";

const REASONS = ["El cliente ya no lo necesita", "Orden duplicada", "Datos equivocados"];

export default function CancelOrderWindow({ order, actor, onClose, onCancel, cancelling }) {
  const [reason, setReason] = useState("");
  const labelId = useId();
  const hintId = useId();
  const written = reason.trim();
  const minLength = actor.isSemiAdmin ? SEMI_ADMIN_MIN_REASON_LENGTH : 1;
  const isShort = written.length > 0 && written.length < minLength;

  return (
    <BoardWindow
      title="¿Cancelar esta orden?"
      busy={cancelling}
      onClose={onClose}
      footer={(
        <div className="sw-buttons sw-buttons--end">
          <button type="button" className="sw-button sw-button--soft" disabled={cancelling} onClick={onClose}>Mantener orden</button>
          <button type="button" className="sw-button sw-button--danger" disabled={cancelling || written.length < minLength} onClick={() => onCancel(written)}>
            {cancelling ? "Cancelando…" : "Sí, cancelar"}
          </button>
        </div>
      )}
    >
      <div className="sw-chosen">
        <PersonLabel name={order.client_name || "Sin cliente"} detail={<span className="ob-code">Orden {getOrderCode(order)}</span>} />
      </div>
      <div className="sw-field">
        <span className="sw-label" id={labelId}>¿Por qué se cancela?</span>
        <div className="sw-reasons" role="group" aria-labelledby={labelId}>
          {REASONS.map((label) => (
            <button key={label} type="button" className="sw-pill" aria-pressed={reason === label} disabled={cancelling} onClick={() => setReason(label)}>
              {label}
            </button>
          ))}
        </div>
        <textarea
          className="sw-input sw-textarea"
          aria-labelledby={labelId}
          aria-describedby={isShort ? hintId : undefined}
          placeholder="Escribe el motivo"
          value={reason}
          disabled={cancelling}
          onChange={(event) => setReason(event.target.value)}
        />
        {isShort && <small id={hintId} className="sw-muted">Escribe al menos {minLength} caracteres.</small>}
      </div>
      <p className="sw-hint">La orden queda como Cancelada y no se puede reactivar fácilmente.</p>
    </BoardWindow>
  );
}
