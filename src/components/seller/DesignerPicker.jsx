// "¿Quién la va a diseñar?": the designers as a list and the button that sends the order.
import { useCallback, useEffect, useState } from "react";
import { listActiveDesigners } from "../../services/profilesService";
import { getFirstName } from "../../utils/orderPresentation";
import { toUserMessage } from "../../utils/userFacingError";
import PersonPicker from "../workbench/PersonPicker";

export default function DesignerPicker({ order, onBack, onSend, sending = false }) {
  const [designers, setDesigners] = useState(null);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const previousId = order.designer_id;

  const load = useCallback(async () => {
    setError("");
    setDesigners(null);
    try {
      const { data, error: listError } = await listActiveDesigners();
      if (listError) throw listError;
      const people = data || [];
      setDesigners(people);
      // The one who had it before; with only one designer there is nothing to choose.
      const suggested = people.find((person) => person.id === previousId) || (people.length === 1 ? people[0] : null);
      setSelectedId(suggested?.id || "");
    } catch (loadError) {
      setError(toUserMessage(loadError, "No se pudieron cargar los diseñadores.", { context: "DesignerPicker" }).message);
    }
  }, [previousId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = designers?.find((person) => person.id === selectedId);
  const sendLabel = selected ? `Enviar a ${getFirstName(selected.name)}` : "Enviar a Diseño";

  return (
    <div className="of-choose">
      <PersonPicker
        label="¿Quién la va a diseñar?"
        people={designers?.map(({ id, name }) => ({ id, name: name || "Diseñador", detail: id === previousId ? "La tuvo antes" : undefined }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        loadingText="Cargando diseñadores…"
        emptyText="No hay diseñadores activos. Pide a Administración que agregue uno."
        error={error}
        onRetry={load}
        disabled={sending}
      />
      <div className="bw-buttons bw-buttons--end">
        <button type="button" className="bw-button bw-button--soft" disabled={sending} onClick={onBack}>Volver</button>
        <button type="button" className="bw-button" disabled={!selected || sending} onClick={() => onSend(selected)}>
          {sending ? "Enviando…" : sendLabel}
        </button>
      </div>
    </div>
  );
}
