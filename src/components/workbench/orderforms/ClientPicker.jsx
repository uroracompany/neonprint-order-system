// The client of an order in the windows of Sales: search one, register a new one without leaving, or change the chosen one.
import { useEffect, useMemo, useRef, useState } from "react";
import useClientForm from "../../../hooks/useClientForm";
import { filterClientsByQuery, formatPhoneForDisplay, normalizeClientPhone } from "../../../utils/clients";
import PersonOption, { PersonLabel } from "../PersonOption";
import BoardIcon from "../orderboard/BoardIcon";
import ClientFields from "./ClientFields";
import "./OrderForms.css";

const MAX_SUGGESTIONS = 4;

function NewClientStep({ typed, userId, isSemiAdmin, onUse, onSaved, onBack, onBusy }) {
  // What was typed in the search is the name of the client, or their phone.
  const [initialValues] = useState(() => (
    normalizeClientPhone(typed).length >= 3 && !/\p{L}/u.test(typed) ? { phone: typed } : { name: typed }
  ));
  const nameRef = useRef(null);
  const client = useClientForm({ active: true, userId, initialValues, createWithSemiAdminCommand: isSemiAdmin, warnsAboutPhone: true });
  const { form, samePhone, save, saving } = client;
  const isReady = Boolean(form.name.trim() && form.phone.trim() && !samePhone);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!isReady || saving) return;
    onBusy(true);
    const saved = await save();
    onBusy(false);
    if (saved) onSaved(saved.client, { reusedExisting: saved.reusedExisting });
  };

  return (
    <form className="of-new-client" onSubmit={submit}>
      <ClientFields client={client} nameRef={nameRef} useExistingLabel="Usarlo" onUseExisting={onUse} />
      <div className="of-new-client__buttons">
        <button type="button" className="bw-link" disabled={saving} onClick={onBack}>Volver</button>
        <button type="submit" className="bw-button" disabled={!isReady || saving}>{saving ? "Guardando…" : "Guardar y usar"}</button>
      </div>
    </form>
  );
}

function ClientSearch({ inputRef, takesFocus, query, onQueryChange, clients, loading, recentClientIds, onSearch, onPick, onAdd }) {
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
            else onAdd(typed);
          }}
        />
      </div>
      <div className="po-list">
        {loading && !clients.length && <p className="bw-muted" role="status">Cargando clientes…</p>}
        {suggestions.map((client) => (
          <PersonOption key={client.id} name={client.name || "Sin nombre"} detail={formatPhoneForDisplay(client.phone)} onClick={() => onPick(client)} />
        ))}
        <button type="button" className="po po--add" onClick={() => onAdd(suggestions.length ? "" : typed)}>
          <span className="po-avatar" aria-hidden="true"><BoardIcon name="plus" /></span>
          {typed && !suggestions.length ? `Agregar «${typed}»` : "Cliente nuevo"}
        </button>
      </div>
    </>
  );
}

export default function ClientPicker({
  client,
  // Gets the client, or null to choose again.
  onChange,
  // Whether something is half-written.
  onDraftChange,
  onBusy,
  // The search field, when the window starts in it.
  inputRef,
  disabled = false,
  // Why this client cannot be changed.
  lockedReason = "",
  userId,
  isSemiAdmin,
  clients,
  loading = false,
  recentClientIds,
  onSearch,
  onClientSaved,
}) {
  const ownInputRef = useRef(null);
  const [query, setQuery] = useState("");
  // The text the new client starts with, or null while searching.
  const [newClientText, setNewClientText] = useState(null);
  // When it opens, the window decides where to start; coming back to the search starts in it.
  const [hasMoved, setHasMoved] = useState(false);
  const hasDraft = Boolean(query.trim()) || newClientText !== null;

  useEffect(() => {
    onDraftChange(hasDraft);
  }, [hasDraft, onDraftChange]);

  const pick = (next) => {
    setHasMoved(true);
    setQuery("");
    setNewClientText(null);
    onChange(next);
  };

  let content;
  if (client) {
    content = (
      <div className="bw-chosen">
        <PersonLabel name={client.name || "Sin nombre"} detail={formatPhoneForDisplay(client.phone)} />
        {!lockedReason && <button type="button" className="bw-link" disabled={disabled} onClick={() => pick(null)}>Cambiar</button>}
      </div>
    );
  } else if (newClientText !== null) {
    content = (
      <NewClientStep
        typed={newClientText}
        userId={userId}
        isSemiAdmin={isSemiAdmin}
        onUse={pick}
        onSaved={(saved, options) => {
          onClientSaved(saved, options);
          pick(saved);
        }}
        onBack={() => setNewClientText(null)}
        onBusy={onBusy}
      />
    );
  } else {
    content = (
      <ClientSearch
        inputRef={inputRef || ownInputRef}
        takesFocus={hasMoved}
        query={query}
        onQueryChange={setQuery}
        clients={clients}
        loading={loading}
        recentClientIds={recentClientIds}
        onSearch={onSearch}
        onPick={pick}
        onAdd={(text) => {
          setHasMoved(true);
          setNewClientText(text);
        }}
      />
    );
  }

  return (
    <div className="bw-field">
      <span className="bw-label">Cliente</span>
      {content}
      {client && lockedReason && <p className="bw-muted">{lockedReason}</p>}
    </div>
  );
}
