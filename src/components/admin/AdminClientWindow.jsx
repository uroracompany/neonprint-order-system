// A client: what they bought, month by month, what they owe and in what their latest orders are. `view`: presentClient.
// onSaved(message): they were retired or restored.
import { useCallback, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import { listClientOrders, listClientPurchases, restoreClient, retireClient } from "../../services/adminPeopleService";
import { getPurchases, getPurchasesStart } from "../../utils/adminClientView";
import { getOrderAnswer, getOrderWork } from "../../utils/adminOrderView";
import { buildClientWhatsAppUrl } from "../../utils/clientWhatsApp";
import { ADMIN_ORDER_SELECT } from "../../utils/orderListSelect";
import { getOrderCode } from "../../utils/orderStage";
import SmallColumns from "../charts/SmallColumns";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ConfirmWindow from "../workbench/ConfirmWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "../workbench/orderpage/OrderPage.css";
import AdminTiles from "./AdminTiles";
import "./Admin.css";

const SHOWN_ORDERS = 3;

export default function AdminClientWindow({ view, onEdit, onOpenOrder, onSaved, onMessage, onClose }) {
  const { id, order: client, isRetired } = view;
  const read = useCallback(async () => {
    const [orders, purchases] = await Promise.all([listClientOrders(id, ADMIN_ORDER_SELECT, SHOWN_ORDERS), listClientPurchases(id, getPurchasesStart())]);
    return { data: { orders: orders.data, purchases: purchases.data }, error: orders.error || purchases.error };
  }, [id]);
  const { data, failed, refresh } = useLatestRead(read, { name: "el cliente" });
  const [isAsking, setIsAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const months = data && getPurchases(data.purchases);
  const whatsApp = buildClientWhatsAppUrl(view.phone, "Hola, le escribimos de Neon Print.");

  const change = async (request, message) => {
    setBusy(true);
    const { error } = await request(id);
    setBusy(false);
    setIsAsking(false);
    if (error) onMessage(error.message, "error");
    else onSaved(message);
  };

  return (
    <BoardWindow
      title={view.client}
      stage={view.isGone ? "returned" : "quote"}
      wide
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          {isRetired
            ? <button type="button" className="bw-button" disabled={busy} onClick={() => change(restoreClient, `${view.client} volvió a los clientes`)}>{busy ? "Guardando…" : "Volver a la lista"}</button>
            : (
              <>
                <button type="button" className="bw-link" disabled={busy} onClick={() => setIsAsking(true)}>Dar de baja</button>
                <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onEdit}>Editar</button>
                {whatsApp && <a className="bw-button" href={whatsApp} target="_blank" rel="noopener noreferrer"><BoardIcon name="whatsapp" size={17} />Escribir por WhatsApp</a>}
              </>
            )}
        </div>
      )}
    >
      <AdminTiles
        tiles={[
          { label: "Compró en 6 meses", value: view.bought },
          { label: "Debe", value: view.debt, alert: view.owes },
          { label: "Último pedido", value: view.last, alert: view.isGone },
        ]}
      />
      {client.notes && <p className="bw-muted">{client.notes}</p>}
      {failed && <BoardNote action={{ label: "Reintentar", onClick: refresh }}>No se pudieron cargar sus compras.</BoardNote>}
      {months?.some((month) => month.value > 0) && <SmallColumns items={months} label={`Compras por mes: ${months.map((month) => `${month.label} ${month.text}`).join(", ")}`} />}
      {data?.orders.length > 0 && (
        <section className="ad-part">
          <h3>Sus órdenes</h3>
          <ul className="ad-rows">
            {data.orders.map((order) => (
              <li key={order.id}>
                <p><b>{getOrderAnswer(order)}</b><small className="ad-cut">{getOrderCode(order)} · {getOrderWork(order) || "Sin descripción"}</small></p>
                <button type="button" className="op-button" aria-label={`Abrir la orden ${getOrderCode(order)}`} onClick={() => onOpenOrder(order.id)}>Abrir</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {isAsking && (
        <ConfirmWindow
          title={`¿Dar de baja a ${view.client}?`}
          hint="No aparece más al crear órdenes. Las que ya tiene siguen igual, y puedes devolverlo a la lista cuando quieras."
          confirmLabel="Dar de baja"
          busyLabel="Guardando…"
          danger
          busy={busy}
          onClose={() => setIsAsking(false)}
          onConfirm={() => change(retireClient, `${view.client} quedó de baja`)}
        />
      )}
    </BoardWindow>
  );
}
