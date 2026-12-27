// Writes one more thing that the client asked for, in an order that exists. Mount it to open it; onSaved() when it is saved.
import { useRef, useState } from "react";
import { useRequestDraft } from "../../hooks/useRequestDraft";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import LeaveQuestion from "../workbench/orderforms/LeaveQuestion";
import RequestFields from "./RequestFields";

export default function RequestWindow({ order, hint, onClose, onSaved }) {
  const draft = useRequestDraft();
  const [saving, setSaving] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const inputRef = useRef(null);
  const close = () => (draft.isEmpty || isLeaving ? onClose() : setIsLeaving(true));
  const save = async () => {
    setSaving(true);
    const problem = await draft.save(order.id);
    setSaving(false);
    if (!problem) onSaved();
  };
  return (
    <BoardWindow
      title="Lo que pidió el cliente"
      busy={saving}
      initialFocusRef={inputRef}
      onClose={close}
      footer={isLeaving ? (
        <LeaveQuestion question="¿Salir sin guardar?" stayLabel="Seguir escribiendo" onLeave={onClose} onStay={() => setIsLeaving(false)} />
      ) : (
        <button type="button" className="bw-button" disabled={saving || draft.isEmpty} onClick={save}>{saving ? "Guardando…" : "Guardar"}</button>
      )}
    >
      <OrderSummaryRow order={order} />
      <RequestFields draft={draft} label="¿Qué pidió?" disabled={saving} inputRef={inputRef} />
      {hint && <p className="bw-hint">{hint}</p>}
    </BoardWindow>
  );
}
