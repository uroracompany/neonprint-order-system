// Passes one file to another person of the same area. `onConfirm(userId)`.
import { useEffect, useState } from "react";
import { listTeammates } from "../../services/productionService";
import { toUserMessage } from "../../utils/userFacingError";
import BoardWindow from "../workbench/BoardWindow";
import PersonPicker from "../workbench/PersonPicker";

export default function TransferWindow({ item, busy = false, onConfirm, onClose }) {
  const [people, setPeople] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const orderId = item.file.order_id;

  useEffect(() => {
    let current = true;
    setPeople(null);
    setError("");
    listTeammates(orderId).then(({ data, error: loadError }) => {
      if (!current) return;
      if (loadError) {
        setError(toUserMessage(loadError, "No se pudo cargar la lista de personas.", { context: "TransferWindow" }).message);
        return;
      }
      setPeople(data);
      setSelectedId(data.length === 1 ? data[0].id : "");
    });
    return () => { current = false; };
  }, [attempt, orderId]);

  return (
    <BoardWindow
      title="Pasar a otra persona"
      description={`${item.name}, de la orden ${item.order.code}. Deja de estar en tu lista y le llega a quien elijas.`}
      stage="production"
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={busy || !selectedId} onClick={() => onConfirm(selectedId)}>{busy ? "Pasando…" : "Pasar el archivo"}</button>
        </div>
      )}
    >
      <PersonPicker
        label="¿Quién lo va a hacer?"
        people={people}
        selectedId={selectedId}
        onSelect={setSelectedId}
        loadingText="Cargando personas…"
        emptyText="No hay otra persona activa en tu área."
        error={error}
        onRetry={() => setAttempt((count) => count + 1)}
        disabled={busy}
      />
    </BoardWindow>
  );
}
