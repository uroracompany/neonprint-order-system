// What the client asked for, in the page of the order: each thing with its photos, its author and its hour, the latest first and in
// dark. Nothing is rewritten: a change of the client is one more. `canWrite`: this person attends the client and the order is open.
// `hideEmpty`: for whoever only reads it.
import { useState } from "react";
import { useOrderRequests } from "../../hooks/useOrderRequests";
import { removeOrderRequest } from "../../services/orderRequestsService";
import { normalizeOrderStatus, ORDER_STATUS } from "../../utils/constants";
import { getOrderActionError } from "../../utils/orderStale";
import { formatMoment } from "../../utils/orderStage";
import OrderFileThumbnail from "../orders/OrderFileThumbnail";
import BoardNote from "../workbench/BoardNote";
import ConfirmWindow from "../workbench/ConfirmWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ImagesWindow from "../workbench/orderpage/ImagesWindow";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import RequestWindow from "./RequestWindow";
import "./requests.css";

const TITLE = "Lo que pidió el cliente";
const LATEST = 3;

export default function OrderRequestsCard({ order, canWrite = false, hideEmpty = false }) {
  const { requests, isReady, failed, refresh } = useOrderRequests(order.id);
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const [removing, setRemoving] = useState({ busy: false, problem: "" });
  const close = () => {
    setOpen(null);
    setRemoving({ busy: false, problem: "" });
  };
  const remove = async () => {
    setRemoving({ busy: true, problem: "" });
    const { error } = await removeOrderRequest(open.request.id);
    if (error) {
      setRemoving({ busy: false, problem: getOrderActionError(error, "No se pudo quitar.", "order-request") });
      return;
    }
    close();
    void refresh();
  };

  if (!requests.length && (hideEmpty || !canWrite)) return null;
  const shown = all ? requests : requests.slice(0, LATEST);
  const isWithDesign = normalizeOrderStatus(order.status) !== ORDER_STATUS.PENDING;
  return (
    <OrderPageCard
      title={TITLE}
      className="op-wide rq-card"
      aside={canWrite && (
        <button type="button" className="op-button is-soft" onClick={() => setOpen({ key: "add" })}>
          <BoardIcon name="plus" size={16} strokeWidth={2.6} />{requests.length ? "Agregar un cambio" : "Escribir"}
        </button>
      )}
    >
      {!requests.length && <p className="bw-muted">{failed ? "No se pudo leer. Se intentará otra vez en un momento." : isReady ? "Escribe el pedido y agrega las fotos que envió: Diseño las ve en la orden." : "Cargando…"}</p>}
      {shown.length > 0 && (
        <ul className="rq-list">
          {shown.map((request) => (
            <li key={request.id}>
              {request.body && <p>{request.body}</p>}
              {request.files.length > 0 && (
                <button type="button" className="rq-photos" aria-label={request.files.length === 1 ? "Ver la foto en grande" : `Ver las ${request.files.length} fotos en grande`} onClick={() => setOpen({ key: "photos", request })}>
                  {request.files.map((file) => <OrderFileThumbnail key={file.id} className="rq-photo" url={file.reference} name={file.name} />)}
                </button>
              )}
              <small>
                {[request.author_name, formatMoment(request.created_at)].filter(Boolean).join(" · ")}
                {request.can_remove && <button type="button" className="op-link" onClick={() => setOpen({ key: "remove", request })}>Quitar</button>}
              </small>
            </li>
          ))}
        </ul>
      )}
      {requests.length > LATEST && <button type="button" className="op-link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Ver solo lo último" : `Ver los ${requests.length}`}</button>}
      {open?.key === "add" && (
        <RequestWindow
          order={order}
          hint={isWithDesign && order.designer_id ? "Diseño recibe un aviso. Lo que ya estaba escrito se queda." : undefined}
          onClose={close}
          onSaved={() => {
            close();
            void refresh();
          }}
        />
      )}
      {open?.key === "photos" && <ImagesWindow title={TITLE} images={open.request.files.map(({ reference, name }) => ({ url: reference, name }))} onClose={close} />}
      {open?.key === "remove" && (
        <ConfirmWindow title="¿Quitar esto del pedido?" confirmLabel="Quitar" busyLabel="Quitando…" danger busy={removing.busy} onConfirm={remove} onClose={close}>
          {open.request.body && <p className="bw-hint">{open.request.body}</p>}
          {removing.problem && <BoardNote>{removing.problem}</BoardNote>}
        </ConfirmWindow>
      )}
    </OrderPageCard>
  );
}
