// "Editar la orden": the client, the work, the delivery day and the priority. `canChangePriority`: the stage still lets it.
// onSave(order, changes): only what changed, with the names of the database; it rejects when it could not be saved.
import { useId, useState } from "react";
import { getDeliveryProblem, getOrderFormChanges, getOrderFormValues } from "../../utils/designerOrderForm";
import { getOrderCode, getOrderStage } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ClientPicker from "../workbench/orderforms/ClientPicker";
import DeliveryPicker from "../workbench/orderforms/DeliveryPicker";
import LeaveQuestion from "../workbench/orderforms/LeaveQuestion";
import PriorityPicker from "../workbench/orderforms/PriorityPicker";

export default function AdminEditWindow({ order: openedOrder, canChangePriority, clientFields, onClose, onSave }) {
  const workId = useId();
  // The order as it was opened: if someone changes it meanwhile, the server refuses instead of overwriting their change.
  const [order] = useState(openedOrder);
  const [edits, setEdits] = useState({});
  const [hasDraft, setHasDraft] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const values = { ...getOrderFormValues(order), ...edits };
  const changes = getOrderFormChanges(order, values);
  const isTouched = Object.keys(changes).length > 0;

  const change = (field) => (value) => {
    setError("");
    setEdits((current) => ({ ...current, [field]: value }));
  };
  const requestClose = () => {
    if ((isTouched || hasDraft) && !isLeaving) setIsLeaving(true);
    else onClose();
  };
  const save = async () => {
    const problem = getDeliveryProblem(values, order);
    setError(problem);
    if (problem || saving) return;
    setSaving(true);
    try {
      await onSave(order, changes, values);
    } catch (saveError) {
      setError(saveError.message);
      setSaving(false);
    }
  };

  let footer = null;
  if (isLeaving) footer = <LeaveQuestion question="¿Salir sin guardar los cambios?" stayLabel="Seguir editando" onLeave={onClose} onStay={() => setIsLeaving(false)} />;
  else if (values.client) footer = <button type="button" className="bw-button" disabled={saving || !isTouched} onClick={save}>{saving ? "Guardando…" : "Guardar cambios"}</button>;

  return (
    <BoardWindow title="Editar orden" eyebrow={<span className="ob-code">Orden {getOrderCode(order)}</span>} stage={getOrderStage(order.status).stage} busy={saving} onClose={requestClose} footer={footer}>
      {error && <BoardNote>{error}</BoardNote>}
      <ClientPicker client={values.client} onChange={change("client")} onDraftChange={setHasDraft} onBusy={setSaving} disabled={saving} {...clientFields} />
      {values.client && (
        <>
          <div className="bw-field">
            <label className="bw-label" htmlFor={workId}>Trabajo</label>
            <textarea id={workId} className="bw-input bw-textarea" placeholder="Qué se va a hacer, medidas y material" maxLength={5000} value={values.description} disabled={saving} onChange={(event) => change("description")(event.target.value)} />
          </div>
          {canChangePriority && <PriorityPicker urgent={values.urgent} onChange={change("urgent")} disabled={saving} />}
          <DeliveryPicker value={values.deliveryDate} onChange={change("deliveryDate")} disabled={saving} allowsUndecided={!order.delivery_date} />
        </>
      )}
    </BoardWindow>
  );
}
