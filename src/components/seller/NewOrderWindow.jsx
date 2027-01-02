// "Nueva orden" of the Semi-Administrador and Administración: first the client (or a new one, without leaving the window), then priority and delivery. Mount
// it to open it; `onCreated` gets the order. `isAdmin`: Administración also says which designer has it.
import { useEffect, useRef, useState } from "react";
import { useRequestDraft } from "../../hooks/useRequestDraft";
import { createSellerOrder } from "../../services/sellerOrdersService";
import { isDeliveryDateInPast } from "../../utils/deliveryDate";
import { toUserMessage } from "../../utils/userFacingError";
import StartPicker from "../hats/StartPicker";
import RequestFields from "../requests/RequestFields";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ClientPicker from "../workbench/orderforms/ClientPicker";
import DeliveryPicker from "../workbench/orderforms/DeliveryPicker";
import LeaveQuestion from "../workbench/orderforms/LeaveQuestion";
import PriorityPicker from "../workbench/orderforms/PriorityPicker";

export default function NewOrderWindow({
  onClose,
  onCreated,
  userId,
  isSemiAdmin,
  isAdmin = false,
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
  const request = useRequestDraft();
  // The order that already exists while what the client asked for could not be saved.
  const [created, setCreated] = useState(null);
  const [designerId, setDesignerId] = useState(userId);
  const [isLeaving, setIsLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const orderIdRef = useRef(null);
  // Where each step starts: the search, and with a client the first choice.
  const startRef = useRef(null);
  const hasClient = Boolean(client);
  const isTouched = Boolean(client || hasDraft || urgent || deliveryDate || !request.isEmpty);

  // Retrying the same order keeps its id, so it is never created twice; any change makes it another order.
  const update = (setter) => (value) => {
    orderIdRef.current = null;
    setError("");
    setter(value);
  };
  const changeUrgent = update(setUrgent);
  const changeDate = update(setDeliveryDate);
  const changeDesigner = update(setDesignerId);
  const changeClient = update(setClient);

  useEffect(() => {
    if (hasClient) startRef.current?.focus({ preventScroll: true });
  }, [hasClient]);

  const requestClose = () => {
    if (created) onCreated(created);
    else if (isTouched && !isLeaving) setIsLeaving(true);
    else onClose();
  };

  // The order is created only once; what the client asked for can be tried again.
  const finish = async (order) => {
    setSaving(true);
    const problem = request.isEmpty ? "" : await request.save(order.id);
    if (!problem) {
      onCreated(order);
      return;
    }
    setCreated(order);
    setSaving(false);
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
      const { data, error: createError } = await createSellerOrder({ orderId: orderIdRef.current, client, urgent, deliveryDate, userId, isSemiAdmin, designerId: isAdmin ? designerId : null });
      if (createError || !data) throw createError || new Error("La orden creada no llegó.");
      await finish(data);
    } catch (createError) {
      setError(toUserMessage(createError, "No se pudo crear la orden. Inténtalo de nuevo en unos minutos.", { context: "crear-orden" }).message);
      setSaving(false);
    }
  };

  const isFixed = saving || Boolean(created);
  let footer = null;
  if (isLeaving) {
    footer = <LeaveQuestion question="¿Salir sin crear la orden?" stayLabel="Seguir creando" onLeave={onClose} onStay={() => setIsLeaving(false)} />;
  } else if (created) {
    footer = (
      <div className="bw-buttons bw-buttons--end">
        <button type="button" className="bw-button bw-button--soft" disabled={saving} onClick={() => onCreated(created)}>Seguir sin eso</button>
        <button type="button" className="bw-button" disabled={saving || request.isEmpty} onClick={() => finish(created)}>{saving ? "Guardando…" : "Intentar otra vez"}</button>
      </div>
    );
  } else if (client) {
    footer = <button type="button" className="bw-button" disabled={saving || (isAdmin && !designerId)} onClick={create}>{saving ? "Creando…" : "Crear orden"}</button>;
  }

  return (
    <BoardWindow title="Nueva orden" stage={isAdmin ? "design" : "sales"} onClose={requestClose} busy={saving} initialFocusRef={startRef} footer={footer}>
      {error && <BoardNote>{error}</BoardNote>}
      {created && <BoardNote tone="sales">La orden ya está creada. Falta guardar lo que pidió el cliente.</BoardNote>}
      <ClientPicker
        client={client}
        onChange={changeClient}
        onDraftChange={setHasDraft}
        onBusy={setSaving}
        inputRef={startRef}
        disabled={isFixed}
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
          {isAdmin && <StartPicker personId={designerId} userId={userId} onChange={changeDesigner} disabled={isFixed} />}
          <PriorityPicker urgent={urgent} onChange={changeUrgent} disabled={isFixed} startRef={startRef} />
          <DeliveryPicker value={deliveryDate} onChange={changeDate} disabled={isFixed} />
          <RequestFields draft={request} label="Lo que pidió el cliente" optional disabled={saving} />
        </>
      )}
    </BoardWindow>
  );
}
