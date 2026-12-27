// Hands an order over to its client, the same window for Entrega, Diseño and the Semi-Administrador (ADR 0011). Mount it to open
// it. `onConfirm({ receiver, comment, executor })`: empty means the client, no comment and oneself; the window stays open until
// the page closes it.
// - picture: what goes beside the order, such as its files.
// - canNameOther: Entrega can say that somebody else took it. The others sign it themselves; `note` says so.
import { useState } from "react";
import { MAX_HANDOVER_COMMENT, MAX_PERSON_NAME } from "../../utils/handover";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import ChoiceField from "../workbench/ChoiceField";
import TextField from "../workbench/TextField";

const OTHER = "other";

export default function DeliverOrderWindow({ order, picture = null, canNameOther = false, note = "", busy = false, onClose, onConfirm }) {
  const [draft, setDraft] = useState({ by: "me", executor: "", to: "client", receiver: "", comment: "" });
  const change = (field) => (value) => setDraft((current) => ({ ...current, [field]: value }));
  const executor = draft.by === OTHER ? draft.executor.trim() : "";
  const receiver = draft.to === OTHER ? draft.receiver.trim() : "";
  const isReady = (draft.by !== OTHER || executor) && (draft.to !== OTHER || receiver);
  const confirm = (event) => {
    event.preventDefault();
    if (isReady && !busy) onConfirm({ executor, receiver, comment: draft.comment.trim() });
  };

  return (
    <BoardWindow
      title="Entregar orden"
      stage="delivery"
      onTop
      busy={busy}
      closeOnBackdrop={false}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="submit" form="deliver-order" className="bw-button" disabled={busy || !isReady}>{busy ? "Guardando…" : "Confirmar entrega"}</button>
        </div>
      )}
    >
      <OrderSummaryRow order={order}>{picture}</OrderSummaryRow>
      <form id="deliver-order" className="bw-form" onSubmit={confirm}>
        {canNameOther && (
          <ChoiceField label="¿Quién la entrega?" value={draft.by} options={[{ value: "me", label: "Yo" }, { value: OTHER, label: "Otra persona" }]} disabled={busy} onChange={change("by")} />
        )}
        {draft.by === OTHER && <TextField label="Nombre de quien la lleva" value={draft.executor} maxLength={MAX_PERSON_NAME} disabled={busy} autoFocus onChange={change("executor")} />}
        <ChoiceField label="¿Quién la recibe?" value={draft.to} options={[{ value: "client", label: "El cliente" }, { value: OTHER, label: "Otra persona" }]} disabled={busy} onChange={change("to")} />
        {draft.to === OTHER && <TextField label="Nombre de quien la recibe" value={draft.receiver} maxLength={MAX_PERSON_NAME} disabled={busy} autoFocus onChange={change("receiver")} />}
        <label className="bw-field">
          <span className="bw-label">Comentario (opcional)</span>
          <textarea className="bw-input bw-textarea" placeholder="Ej. La recogió en el local" value={draft.comment} maxLength={MAX_HANDOVER_COMMENT} disabled={busy} onChange={(event) => change("comment")(event.target.value)} />
        </label>
        {note && <p className="bw-hint">{note}</p>}
      </form>
    </BoardWindow>
  );
}
