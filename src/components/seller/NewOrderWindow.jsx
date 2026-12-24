// "Nueva orden" of Sales: first the client (or a new one, without leaving the window), then priority and delivery. Mount
// it to open it; `onCreated` gets the order.
import { useEffect, useMemo, useRef, useState } from "react";
import useClientForm from "../../hooks/useClientForm";
import { createSellerOrder } from "../../services/sellerOrdersService";
import { filterClientsByQuery, formatPhone, normalizeClientPhone } from "../../utils/clients";
import { getMinimumDeliveryDate, isDeliveryDateInPast } from "../../utils/deliveryDate";
import { toUserMessage } from "../../utils/userFacingError";
import BoardWindow from "../workbench/BoardWindow";
import PersonOption, { PersonLabel } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ClientFields from "./ClientFields";
import "./SellerWindows.css";

const MAX_SUGGESTIONS = 4;
const nextDay = (dayKey) => new Date(Date.parse(`${dayKey}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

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
    <form className="sw-new-client" onSubmit={submit}>
      <ClientFields client={client} nameRef={nameRef} useExistingLabel="Usarlo" onUseExisting={onUse} />
      <div className="sw-new-client__buttons">
        <button type="button" className="sw-link" disabled={saving} onClick={onBack}>Volver</button>
        <button type="submit" className="sw-button" disabled={!isReady || saving}>{saving ? "Guardando…" : "Guardar y usar"}</button>
      </div>
    </form>
  );
}

function ClientSearch({ inputRef, query, onQueryChange, clients, loading, recentClientIds, onSearch, onPick, onAdd }) {
  const typed = query.trim();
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
      <div className="sw-search">
        <BoardIcon name="search" />
        <input
          ref={inputRef}
          className="sw-input"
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
        {loading && !clients.length && <p className="sw-muted" role="status">Cargando clientes…</p>}
        {suggestions.map((client) => (
          <PersonOption key={client.id} name={client.name || "Sin nombre"} detail={formatPhone(client.phone)} onClick={() => onPick(client)} />
        ))}
        <button type="button" className="po po--add" onClick={() => onAdd(suggestions.length ? "" : typed)}>
          <span className="po-avatar" aria-hidden="true"><BoardIcon name="plus" /></span>
          {typed && !suggestions.length ? `Agregar «${typed}»` : "Cliente nuevo"}
        </button>
      </div>
    </>
  );
}

export default function NewOrderWindow({
  onClose,
  onCreated,
  userId,
  isSemiAdmin,
  initialClient = null,
  clients,
  clientsLoading = false,
  recentClientIds,
  onClientSearch,
  onClientSaved,
}) {
  const [client, setClient] = useState(initialClient);
  const [query, setQuery] = useState("");
  // The text the new client starts with, or null while searching.
  const [newClientText, setNewClientText] = useState(null);
  const [urgent, setUrgent] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState("");
  const [isLeaving, setIsLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const orderIdRef = useRef(null);
  // Where each step starts: the search, and with a client the first choice.
  const startRef = useRef(null);
  const hasClient = Boolean(client);
  const today = getMinimumDeliveryDate();
  const quickDates = [["Hoy", today], ["Mañana", nextDay(today)], ["Por definir", ""]];
  const isCustomDate = !quickDates.some(([, value]) => value === deliveryDate);
  const isTouched = Boolean(client || query.trim() || newClientText !== null || urgent || deliveryDate);

  // Retrying the same order keeps its id, so it is never created twice; any change makes it another order.
  const update = (setter) => (value) => {
    orderIdRef.current = null;
    setError("");
    setter(value);
  };
  const changeUrgent = update(setUrgent);
  const changeDate = update(setDeliveryDate);
  const chooseClient = update((next) => {
    setClient(next);
    setQuery("");
    setNewClientText(null);
  });

  useEffect(() => {
    if (newClientText === null) startRef.current?.focus({ preventScroll: true });
  }, [hasClient, newClientText]);

  const requestClose = () => {
    if (isTouched && !isLeaving) setIsLeaving(true);
    else onClose();
  };

  const create = async () => {
    if (saving) return;
    if (isDeliveryDateInPast(deliveryDate)) {
      setError("La fecha de entrega ya pasó. Elige hoy o un día después.");
      return;
    }
    setSaving(true);
    setError("");
    orderIdRef.current ||= crypto.randomUUID();
    try {
      const { data, error: createError } = await createSellerOrder({ orderId: orderIdRef.current, client, urgent, deliveryDate, userId, isSemiAdmin });
      if (createError || !data) throw createError || new Error("La orden creada no llegó.");
      onCreated(data);
    } catch (createError) {
      setError(toUserMessage(createError, "No se pudo crear la orden. Inténtalo de nuevo en unos minutos.", { context: "crear-orden" }).message);
      setSaving(false);
    }
  };

  let footer = null;
  if (isLeaving) {
    footer = (
      <div className="sw-leave" role="alert">
        <b>¿Salir sin crear la orden?</b>
        <div className="sw-buttons">
          <button type="button" className="sw-button sw-button--ghost" onClick={onClose}>Salir</button>
          <button type="button" className="sw-button" onClick={() => setIsLeaving(false)}>Seguir creando</button>
        </div>
      </div>
    );
  } else if (client) {
    footer = <button type="button" className="sw-button" disabled={saving} onClick={create}>{saving ? "Creando…" : "Crear orden"}</button>;
  }

  return (
    <BoardWindow title="Nueva orden" stage="sales" onClose={requestClose} busy={saving} initialFocusRef={startRef} footer={footer}>
      {error && <p className="sw-note" data-tone="returned" role="alert">{error}</p>}
      <div className="sw-field">
        <span className="sw-label">Cliente</span>
        {client && (
          <div className="sw-chosen">
            <PersonLabel name={client.name || "Sin nombre"} detail={formatPhone(client.phone)} />
            <button type="button" className="sw-link" disabled={saving} onClick={() => chooseClient(null)}>Cambiar</button>
          </div>
        )}
        {!client && newClientText !== null && (
          <NewClientStep
            typed={newClientText}
            userId={userId}
            isSemiAdmin={isSemiAdmin}
            onUse={chooseClient}
            onSaved={(saved, options) => {
              onClientSaved(saved, options);
              chooseClient(saved);
            }}
            onBack={() => setNewClientText(null)}
            onBusy={setSaving}
          />
        )}
        {!client && newClientText === null && (
          <ClientSearch
            inputRef={startRef}
            query={query}
            onQueryChange={setQuery}
            clients={clients}
            loading={clientsLoading}
            recentClientIds={recentClientIds}
            onSearch={onClientSearch}
            onPick={chooseClient}
            onAdd={setNewClientText}
          />
        )}
      </div>
      {client && (
        <>
          <div className="sw-field">
            <span className="sw-label" id="sw-priority">Prioridad</span>
            <div className="sw-segments" role="group" aria-labelledby="sw-priority">
              <button ref={startRef} type="button" aria-pressed={!urgent} disabled={saving} onClick={() => changeUrgent(false)}>
                <BoardIcon name="clock" />Normal
              </button>
              <button type="button" className="is-urgent" aria-pressed={urgent} disabled={saving} onClick={() => changeUrgent(true)}>
                <BoardIcon name="alert" strokeWidth={2.4} />911 · Urgente
              </button>
            </div>
          </div>
          <div className="sw-field">
            <span className="sw-label" id="sw-delivery">Entrega</span>
            <div className="sw-dates" role="group" aria-labelledby="sw-delivery">
              {quickDates.map(([label, value]) => (
                <button key={label} type="button" className="sw-pill" aria-pressed={deliveryDate === value} disabled={saving} onClick={() => changeDate(value)}>{label}</button>
              ))}
              <input
                className={`sw-input${isCustomDate ? " is-chosen" : ""}`}
                type="date"
                aria-label="Fecha de entrega"
                min={today}
                value={deliveryDate}
                disabled={saving}
                onChange={(event) => changeDate(event.target.value)}
              />
            </div>
          </div>
        </>
      )}
    </BoardWindow>
  );
}
