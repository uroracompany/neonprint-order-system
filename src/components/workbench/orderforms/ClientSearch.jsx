// Finds a registered client by name or phone. `onAdd(text)` offers to register a new one; without it, only the ones that
// exist can be chosen.
import { useEffect, useMemo } from "react";
import { filterClientsByQuery, formatPhoneForDisplay } from "../../../utils/clients";
import PersonOption from "../PersonOption";
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderForms.css";

const MAX_SUGGESTIONS = 4;

export default function ClientSearch({ inputRef, takesFocus = false, query, onQueryChange, clients, loading, recentClientIds, onSearch, onPick, onAdd }) {
  const typed = query.trim();
  useEffect(() => {
    if (takesFocus) inputRef.current?.focus({ preventScroll: true });
  }, [inputRef, takesFocus]);

  const suggestions = useMemo(() => {
    if (typed) return filterClientsByQuery(clients, typed, MAX_SUGGESTIONS);
    const byId = new Map(clients.map((client) => [client.id, client]));
    const recent = [...new Set(recentClientIds)].map((id) => byId.get(id)).filter(Boolean);
    return [...new Set([...recent, ...clients])].slice(0, MAX_SUGGESTIONS);
  }, [clients, recentClientIds, typed]);

  // The page has the clients loaded; this also finds the ones it does not have yet.
  useEffect(() => {
    if (typed.length < 2) return undefined;
    const timer = window.setTimeout(() => {
      onSearch(typed).catch((error) => console.warn("No se pudieron buscar clientes:", error?.message || error));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [onSearch, typed]);

  return (
    <>
      <div className="bw-search">
        <BoardIcon name="search" />
        <input
          ref={inputRef}
          className="bw-input"
          type="search"
          aria-label="Buscar cliente"
          placeholder="Nombre o teléfono"
          autoComplete="off"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !typed) return;
            event.preventDefault();
            if (suggestions[0]) onPick(suggestions[0]);
            else onAdd?.(typed);
          }}
        />
      </div>
      <div className="po-list">
        {loading && !clients.length && <p className="bw-muted" role="status">Cargando clientes…</p>}
        {suggestions.map((client) => (
          <PersonOption key={client.id} name={client.name || "Sin nombre"} detail={formatPhoneForDisplay(client.phone)} onClick={() => onPick(client)} />
        ))}
        {onAdd ? (
          <button type="button" className="po po--add" onClick={() => onAdd(suggestions.length ? "" : typed)}>
            <span className="po-avatar" aria-hidden="true"><BoardIcon name="plus" /></span>
            {typed && !suggestions.length ? `Agregar «${typed}»` : "Cliente nuevo"}
          </button>
        ) : typed && !suggestions.length && (
          <p className="bw-muted" role="status">No encontramos a «{typed}». Ventas puede registrarlo.</p>
        )}
      </div>
    </>
  );
}
