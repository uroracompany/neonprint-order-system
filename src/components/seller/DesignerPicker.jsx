// "¿Quién la va a diseñar?": the designers as a list and the button that sends the order. A Semi-Administrador may also
// keep it. The window of a card and the open order share it.
import { useCallback, useEffect, useState } from "react";
import { listActiveDesigners, listActiveSemiAdmins } from "../../services/profilesService";
import { getFirstName } from "../../utils/orderPresentation";
import { toUserMessage } from "../../utils/userFacingError";
import PersonPicker from "../workbench/PersonPicker";

async function loadDesigners({ actorId, isSemiAdmin }) {
  const [designers, semiAdmins] = await Promise.all([
    listActiveDesigners(),
    isSemiAdmin ? listActiveSemiAdmins() : { data: [], error: null },
  ]);
  const error = designers.error || semiAdmins.error;
  if (error) throw error;
  const me = (semiAdmins.data || []).filter((person) => person.id === actorId).map((person) => ({ ...person, name: "Yo", isMe: true }));
  const others = (semiAdmins.data || []).filter((person) => person.id !== actorId);
  return [...me, ...(designers.data || []), ...others];
}

export default function DesignerPicker({ order, actor, onBack, onSend, sending = false }) {
  const [designers, setDesigners] = useState(null);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const { actorId, isSemiAdmin } = actor;
  const previousId = order.designer_id;

  const load = useCallback(async () => {
    setError("");
    setDesigners(null);
    try {
      const people = await loadDesigners({ actorId, isSemiAdmin });
      setDesigners(people);
      // The one who had it before; with only one designer there is nothing to choose.
      const suggested = people.find((person) => person.id === previousId) || (people.length === 1 ? people[0] : null);
      setSelectedId(suggested?.id || "");
    } catch (loadError) {
      setError(toUserMessage(loadError, "No se pudieron cargar los diseñadores.", { context: "DesignerPicker" }).message);
    }
  }, [actorId, isSemiAdmin, previousId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = designers?.find((person) => person.id === selectedId);
  let sendLabel = selected ? `Enviar a ${getFirstName(selected.name)}` : "Enviar a Diseño";
  if (selected?.isMe) sendLabel = "Asignármela";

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
