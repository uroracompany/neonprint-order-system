// The client of an order in the windows of Sales: search one, register a new one without leaving, or change the chosen one.
import { useEffect, useRef, useState } from "react";
import useClientForm from "../../../hooks/useClientForm";
import { formatPhoneForDisplay, normalizeClientPhone } from "../../../utils/clients";
import { PersonLabel } from "../PersonOption";
import ClientFields from "./ClientFields";
import ClientSearch from "./ClientSearch";
import "./OrderForms.css";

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
