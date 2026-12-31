// The designer gives the order to another one, with its files and its invoice. Mount it to open it; `onConfirm(person, note)`.
import { useState } from "react";
import { useRolePeople } from "../../hooks/useRolePeople";
import { getOrderStage } from "../../utils/orderStage";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import PersonPicker from "../workbench/PersonPicker";
import TextField from "../workbench/TextField";

const MAX_NOTE = 500;

export default function PassOrderWindow({ order, userId, busy, onClose, onConfirm }) {
  const { list, failed, retry } = useRolePeople("designer");
  const [personId, setPersonId] = useState(null);
  const [note, setNote] = useState("");
  const people = list && list.filter(({ id }) => id !== userId);
  const person = people?.find(({ id }) => id === personId);

  return (
    <BoardWindow
      title="Pasar a otro diseñador"
      stage={getOrderStage(order.status).stage}
      onTop
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={busy || !person} onClick={() => onConfirm(person, note.trim())}>{busy ? "Guardando…" : "Pasar orden"}</button>
        </div>
      )}
    >
      <OrderSummaryRow order={order} />
      <PersonPicker
        label="¿Quién sigue con ella?"
        people={people}
        selectedId={personId}
        onSelect={setPersonId}
        loadingText="Cargando personas…"
        emptyText="No hay nadie más activo en Diseño."
        error={failed ? "No se pudo cargar la lista de personas." : ""}
        onRetry={retry}
        disabled={busy}
      />
      <TextField label="Nota (opcional)" placeholder="Ej. El cliente viene a las 3" maxLength={MAX_NOTE} value={note} disabled={busy} onChange={setNote} />
    </BoardWindow>
  );
}
