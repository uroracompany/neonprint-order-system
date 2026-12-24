// "¿Quién la va a diseñar?": the designers as a list and the button that sends the order. A Semi-Administrador may also
// keep it. The windows of a new order, a card and the open order share it.
import { useCallback, useEffect, useState } from "react";
import { listActiveDesigners, listActiveSemiAdmins } from "../../services/profilesService";
import { getFirstName } from "../../utils/sellerOrderView";
import { toUserMessage } from "../../utils/userFacingError";
import PersonOption from "../workbench/PersonOption";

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

export default function DesignerPicker({ order, actor, backLabel, onBack, onSend, sending = false }) {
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
    <div className="sw-picker">
      <span className="sw-label" id="sw-picker-label">¿Quién la va a diseñar?</span>
      {error && <div className="sw-note" data-tone="returned" role="alert"><span>{error}</span><button type="button" onClick={load}>Reintentar</button></div>}
      {!error && !designers && <p className="sw-muted" role="status">Cargando diseñadores…</p>}
      {designers?.length === 0 && <p className="sw-muted" role="status">No hay diseñadores activos. Pide a Administración que agregue uno.</p>}
      {designers?.length > 0 && (
        <div className="po-list sw-picker__list" role="group" aria-labelledby="sw-picker-label">
          {designers.map((person) => (
            <PersonOption
              key={person.id}
              name={person.name || "Diseñador"}
              detail={person.id === previousId ? "La tuvo antes" : undefined}
              selected={person.id === selectedId}
              disabled={sending}
              onClick={() => setSelectedId(person.id)}
            />
          ))}
        </div>
      )}
      <div className="sw-buttons">
        <button type="button" className="sw-button sw-button--ghost" disabled={sending} onClick={onBack}>{backLabel}</button>
        <button type="button" className="sw-button" disabled={!selected || sending} onClick={() => onSend(selected)}>
          {sending ? "Enviando…" : sendLabel}
        </button>
      </div>
    </div>
  );
}
