// "Editar orden" of Sales: the client, the delivery day and, when it is theirs to write, the invoice number. The work and
// the files belong to Diseño. Only what changed is sent. Mount it to open it; `onSave` runs the change and closes it.
import { useEffect, useRef, useState } from "react";
import { getDeliveryDateKey, isPastDeliveryDateChange } from "../../utils/deliveryDate";
import { getOrderCode, getOrderStage } from "../../utils/orderStage";
import { canSellerEditInvoice, isOwnOrder } from "../../utils/sellerOrderRules";
import { getOrderActionError } from "../../utils/orderStale";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ClientPicker from "../workbench/orderforms/ClientPicker";
import DeliveryPicker from "../workbench/orderforms/DeliveryPicker";
import LeaveQuestion from "../workbench/orderforms/LeaveQuestion";

export default function EditOrderWindow({
  order: openedOrder,
  actor,
  // The number of the order is the one of its invoice, so it is not written here.
  hasInvoice = false,
  onClose,
  // Gets the order as it was opened and the changes; rejects when they could not be saved.
  onSave,
  clients,
  clientsLoading = false,
  recentClientIds,
  onClientSearch,
  onClientSaved,
}) {
  // The order as it was opened: if someone changes it meanwhile, the server refuses instead of overwriting their change. The page
  // brings then the new version, so that saving again, already warned, works.
  const [order] = useState(openedOrder);
  const [currentClient] = useState(() => (
    order.client_id ? { id: order.client_id, name: order.client_name, phone: order.client_contact } : null
  ));
  const currentDate = getDeliveryDateKey(order.delivery_date);
  const currentInvoice = String(order.invoice_number || "").trim();
  const canChangeClient = !actor.isSemiAdmin || isOwnOrder(order, actor.actorId);

  const [client, setClient] = useState(currentClient);
  const [deliveryDate, setDeliveryDate] = useState(currentDate);
  const [invoice, setInvoice] = useState(currentInvoice);
  const [hasDraft, setHasDraft] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dateRef = useRef(null);
  const chosenId = client?.id;

  // Choosing another client goes on to the delivery.
  useEffect(() => {
    if (chosenId && chosenId !== currentClient?.id) dateRef.current?.focus({ preventScroll: true });
  }, [chosenId, currentClient]);

  const changes = {
    ...(client && client.id !== currentClient?.id
      ? { client_id: client.id, client_name: String(client.name || "").trim(), client_contact: String(client.phone || "").trim() || null }
      : {}),
    ...(deliveryDate !== currentDate ? { delivery_date: deliveryDate || null } : {}),
    ...(invoice.trim() !== currentInvoice ? { invoice_number: invoice.trim() } : {}),
  };
  const hasChanges = Object.keys(changes).length > 0;

  const update = (setter) => (value) => {
    setError("");
    setter(value);
  };

  const requestClose = () => {
    if ((hasChanges || hasDraft) && !isLeaving) setIsLeaving(true);
    else onClose();
  };

  const save = async () => {
    if (saving) return;
    if (currentDate && !deliveryDate) {
      setError("Esta orden ya tiene fecha de entrega. Elige otro día.");
      return;
    }
    if (isPastDeliveryDateChange(deliveryDate, currentDate)) {
      setError("La fecha de entrega ya pasó. Elige hoy o un día después.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({ ...order, updated_at: openedOrder.updated_at }, changes);
    } catch (saveError) {
      setError(getOrderActionError(saveError, "No se pudo guardar. Inténtalo de nuevo en unos minutos.", "editar-orden"));
      setSaving(false);
    }
  };

  let footer = null;
  if (isLeaving) {
    footer = <LeaveQuestion question="¿Salir sin guardar los cambios?" stayLabel="Seguir editando" onLeave={onClose} onStay={() => setIsLeaving(false)} />;
  } else if (client) {
    footer = <button type="button" className="bw-button" disabled={saving || !hasChanges} onClick={save}>{saving ? "Guardando…" : "Guardar cambios"}</button>;
  }

  return (
    <BoardWindow
      title="Editar orden"
      eyebrow={<span className="ob-code">Orden {getOrderCode(order)}</span>}
      stage={getOrderStage(order.status).stage}
      onClose={requestClose}
      busy={saving}
      footer={footer}
    >
      {error && <BoardNote>{error}</BoardNote>}
      <ClientPicker
        client={client}
        onChange={update(setClient)}
        onDraftChange={setHasDraft}
        onBusy={setSaving}
        disabled={saving}
        lockedReason={canChangeClient ? "" : "Solo quien creó la orden puede cambiar el cliente."}
        userId={actor.actorId}
        isSemiAdmin={actor.isSemiAdmin}
        clients={!currentClient || clients.some(({ id }) => id === currentClient.id) ? clients : [currentClient, ...clients]}
        loading={clientsLoading}
        recentClientIds={[currentClient?.id, ...recentClientIds]}
        onSearch={onClientSearch}
        onClientSaved={onClientSaved}
      />
      {client && <DeliveryPicker value={deliveryDate} onChange={update(setDeliveryDate)} disabled={saving} allowsUndecided={!currentDate} startRef={dateRef} />}
      {client && !hasInvoice && canSellerEditInvoice(order, actor) && (
        <label className="bw-field">
          <span className="bw-label">Factura</span>
          <input className="bw-input" autoComplete="off" placeholder="Número de factura" value={invoice} disabled={saving} onChange={(event) => update(setInvoice)(event.target.value)} />
        </label>
      )}
    </BoardWindow>
  );
}
