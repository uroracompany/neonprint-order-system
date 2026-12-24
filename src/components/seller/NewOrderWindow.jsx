// "Nueva orden" of Sales: first the client (or a new one, without leaving the window), then priority and delivery. Mount
// it to open it; `onCreated` gets the order.
import { useEffect, useRef, useState } from "react";
import { createSellerOrder } from "../../services/sellerOrdersService";
import { isDeliveryDateInPast } from "../../utils/deliveryDate";
import { toUserMessage } from "../../utils/userFacingError";
import BoardWindow from "../workbench/BoardWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ClientPicker from "./ClientPicker";
import DeliveryPicker from "./DeliveryPicker";
import LeaveQuestion from "./LeaveQuestion";
import "./SellerWindows.css";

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
  const [hasDraft, setHasDraft] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState("");
  const [isLeaving, setIsLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const orderIdRef = useRef(null);
  // Where each step starts: the search, and with a client the first choice.
  const startRef = useRef(null);
  const hasClient = Boolean(client);
  const isTouched = Boolean(client || hasDraft || urgent || deliveryDate);

  // Retrying the same order keeps its id, so it is never created twice; any change makes it another order.
  const update = (setter) => (value) => {
    orderIdRef.current = null;
    setError("");
    setter(value);
  };
  const changeUrgent = update(setUrgent);
  const changeDate = update(setDeliveryDate);
  const changeClient = update(setClient);

  useEffect(() => {
    if (hasClient) startRef.current?.focus({ preventScroll: true });
  }, [hasClient]);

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
    footer = <LeaveQuestion question="¿Salir sin crear la orden?" stayLabel="Seguir creando" onLeave={onClose} onStay={() => setIsLeaving(false)} />;
  } else if (client) {
    footer = <button type="button" className="bw-button" disabled={saving} onClick={create}>{saving ? "Creando…" : "Crear orden"}</button>;
  }

  return (
    <BoardWindow title="Nueva orden" stage="sales" onClose={requestClose} busy={saving} initialFocusRef={startRef} footer={footer}>
      {error && <p className="bw-note" data-tone="returned" role="alert">{error}</p>}
      <ClientPicker
        client={client}
        onChange={changeClient}
        onDraftChange={setHasDraft}
        onBusy={setSaving}
        inputRef={startRef}
        disabled={saving}
        userId={userId}
        isSemiAdmin={isSemiAdmin}
        clients={clients}
        loading={clientsLoading}
        recentClientIds={recentClientIds}
        onSearch={onClientSearch}
        onClientSaved={onClientSaved}
      />
      {client && (
        <>
          <div className="bw-field">
            <span className="bw-label" id="sw-priority">Prioridad</span>
            <div className="bw-segments" role="group" aria-labelledby="sw-priority">
              <button ref={startRef} type="button" aria-pressed={!urgent} disabled={saving} onClick={() => changeUrgent(false)}>
                <BoardIcon name="clock" />Normal
              </button>
              <button type="button" className="is-urgent" aria-pressed={urgent} disabled={saving} onClick={() => changeUrgent(true)}>
                <BoardIcon name="alert" strokeWidth={2.4} />911 · Urgente
              </button>
            </div>
          </div>
          <DeliveryPicker value={deliveryDate} onChange={changeDate} disabled={saving} />
        </>
      )}
    </BoardWindow>
  );
}
