// "Nueva orden" and "Editar orden" of Diseño: the client and the work on one side, the Voucher filling the other. A new order asks
// first only for the client, as in Ventas, and then grows to show the rest.
// Mount it to open it. Without `order` it creates one. `onSaved` gets the order; the page closes the window.
import { useEffect, useId, useRef, useState } from "react";
import {
  createDesignerOrder,
  updateDesignerOrder,
  uploadNewOrderVoucher,
  uploadReferenceImages,
  uploadVoucher,
} from "../../services/designerOrdersService";
import { describeOrderFormGaps, getDeliveryProblem, getOrderFormChanges, getOrderFormValues } from "../../utils/designerOrderForm";
import { getReferenceImages } from "../../utils/orderAssets";
import { getOrderCode } from "../../utils/orderStage";
import { getOrderActionError } from "../../utils/orderStale";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ClientPicker from "../workbench/orderforms/ClientPicker";
import DeliveryPicker from "../workbench/orderforms/DeliveryPicker";
import LeaveQuestion from "../workbench/orderforms/LeaveQuestion";
import PriorityPicker from "../workbench/orderforms/PriorityPicker";
import ReferenceImagesField from "../workbench/orderforms/ReferenceImagesField";
import VoucherField from "../workbench/orderforms/VoucherField";

const NEW = {
  title: "Nueva orden",
  save: "Crear orden",
  saving: "Creando…",
  failure: "No se pudo crear la orden. Inténtalo de nuevo en unos minutos.",
};
const EDIT = {
  title: "Editar orden",
  save: "Guardar cambios",
  saving: "Guardando…",
  failure: "No se pudieron guardar los cambios. Inténtalo de nuevo en unos minutos.",
};

export default function DesignerOrderWindow({
  order: openedOrder = null,
  initialClient = null,
  userId,
  clients,
  clientsLoading = false,
  recentClientIds,
  onClientSearch,
  onClientSaved,
  // Brings the newest version of the order, when someone changed it first.
  onReload,
  onClose,
  onSaved,
}) {
  const workId = useId();
  // Where each step starts: the search, and with a client the first choice.
  const startRef = useRef(null);
  // What this window already sent for a new order, so that trying again finishes the same one instead of making another.
  const requestRef = useRef({});
  // The version the person is editing, and only what they changed over it.
  const [order, setOrder] = useState(openedOrder);
  const [edits, setEdits] = useState(initialClient ? { client: initialClient } : {});
  const [voucher, setVoucher] = useState(null);
  const [references, setReferences] = useState([]);
  const [hasDraft, setHasDraft] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const words = order ? EDIT : NEW;
  const values = { ...getOrderFormValues(order), ...edits };
  const changes = getOrderFormChanges(order, values);
  const isTouched = Boolean(Object.keys(changes).length || voucher || references.length);
  const wouldLose = isTouched || hasDraft;
  const gaps = describeOrderFormGaps(values, { order, hasVoucher: Boolean(voucher) });
  const savedReferences = getReferenceImages(order);
  const isChoosingClient = !order && !values.client;

  useEffect(() => {
    if (!openedOrder && !isChoosingClient) startRef.current?.focus({ preventScroll: true });
  }, [isChoosingClient, openedOrder]);

  const touch = () => {
    requestRef.current = {};
    setError("");
  };
  const change = (field) => (value) => {
    touch();
    setEdits((current) => ({ ...current, [field]: value }));
  };

  const create = async () => {
    const request = requestRef.current;
    request.orderId ||= crypto.randomUUID();
    request.voucher ||= await uploadNewOrderVoucher(request.orderId, voucher);
    return createDesignerOrder({ orderId: request.orderId, values, voucher: request.voucher, userId });
  };
  const update = async () => {
    const request = requestRef.current;
    [request.voucher, request.references] = await Promise.all([
      request.voucher || (voucher && uploadVoucher(order.id, voucher)),
      request.references || uploadReferenceImages(order.id, references),
    ]);
    const answer = await updateDesignerOrder(order, {
      ...changes,
      ...(request.voucher ? { preview_image: request.voucher } : {}),
      ...(request.references.length ? { reference_images: [...savedReferences, ...request.references] } : {}),
    }, async (id) => {
      const fresh = await onReload(id);
      if (fresh) setOrder(fresh);
      return fresh;
    });
    return answer;
  };

  const save = async () => {
    if (saving) return;
    const problem = getDeliveryProblem(values, order);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const { data, error: saveError } = await (order ? update() : create());
      if (saveError || !data) throw saveError || new Error(words.failure);
      onSaved(data);
    } catch (saveError) {
      setError(getOrderActionError(saveError, words.failure, "designer-order-window"));
      setSaving(false);
    }
  };
  // A new order closes at once. Only leaving an edit half-done asks first.
  const requestClose = () => {
    if (order && wouldLose && !isLeaving) setIsLeaving(true);
    else onClose();
  };

  let footer = null;
  if (isLeaving) {
    footer = <LeaveQuestion question="¿Salir sin guardar los cambios?" stayLabel="Seguir editando" onLeave={onClose} onStay={() => setIsLeaving(false)} />;
  } else if (!isChoosingClient) {
    footer = (
      <div className="of-foot">
        <p role="status">{gaps || (isTouched ? "Todo listo" : "Sin cambios todavía")}</p>
        <button type="button" className="bw-button" disabled={saving || Boolean(gaps) || !isTouched} onClick={save}>
          {saving ? words.saving : words.save}
        </button>
      </div>
    );
  }

  return (
    <BoardWindow
      wide={!isChoosingClient}
      title={words.title}
      eyebrow={order && <span className="ob-code">Orden {getOrderCode(order)}</span>}
      stage="design"
      onClose={requestClose}
      busy={saving}
      // As a new order closes without asking, a stray click outside must not throw away what was filled in.
      closeOnBackdrop={Boolean(order) || !wouldLose}
      initialFocusRef={order ? undefined : startRef}
      footer={footer}
    >
      {error && <BoardNote>{error}</BoardNote>}
      <div className={isChoosingClient ? undefined : "of-columns"}>
        <div>
          <ClientPicker
            client={values.client}
            onChange={change("client")}
            onDraftChange={setHasDraft}
            onBusy={setSaving}
            inputRef={startRef}
            disabled={saving}
            userId={userId}
            isSemiAdmin={false}
            clients={clients}
            loading={clientsLoading}
            recentClientIds={recentClientIds}
            onSearch={onClientSearch}
            onClientSaved={onClientSaved}
          />
          {values.client && (
            <>
              <PriorityPicker urgent={values.urgent} onChange={change("urgent")} disabled={saving} startRef={order ? undefined : startRef} />
              <DeliveryPicker value={values.deliveryDate} onChange={change("deliveryDate")} disabled={saving} />
            </>
          )}
          {!isChoosingClient && (
            <div className="bw-field">
              <label className="bw-label" htmlFor={workId}>Trabajo</label>
              <textarea
                id={workId}
                className="bw-input bw-textarea"
                placeholder="Qué se va a hacer, medidas y material"
                maxLength={5000}
                value={values.description}
                disabled={saving}
                onChange={(event) => change("description")(event.target.value)}
              />
            </div>
          )}
        </div>
        {!isChoosingClient && (
          <div>
            <VoucherField
              file={voucher}
              savedUrl={order?.preview_image}
              disabled={saving}
              onChange={(file) => { touch(); setVoucher(file); }}
            />
            {order && (
              <ReferenceImagesField
                savedUrls={savedReferences}
                files={references}
                disabled={saving}
                onChange={(files) => { touch(); setReferences(files); }}
              />
            )}
          </div>
        )}
      </div>
    </BoardWindow>
  );
}
