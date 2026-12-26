// The windows of what Entrega does with an order, for Entrega and for Administración. `action`: "deliver", "return" or "undo",
// or null. onDeliver, onReturn: as in their windows.
import { useMemo } from "react";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { getHandoverFiles } from "../../utils/deliveryOrderView";
import ConfirmWindow from "../workbench/ConfirmWindow";
import DeliverOrderWindow from "./DeliverOrderWindow";
import { HandoverStrip } from "./HandoverFiles";
import ReturnToProductionWindow from "./ReturnToProductionWindow";

const NO_FILES = [];

export default function DeliveryWindows({ action, order, busy, onClose, onDeliver, onReturn, onUndo }) {
  const files = useMemo(() => (["deliver", "return"].includes(action) ? getHandoverFiles(order) : NO_FILES), [action, order]);
  const thumbnails = useProductionThumbnails(useMemo(() => files.map(({ file }) => file.order_file_id).filter(Boolean), [files]));
  const frame = { order, busy, onClose };
  if (action === "deliver") return <DeliverOrderWindow {...frame} picture={<HandoverStrip files={files} thumbnails={thumbnails} />} canNameOther onConfirm={onDeliver} />;
  if (action === "return") return <ReturnToProductionWindow {...frame} files={files} thumbnails={thumbnails} onConfirm={onReturn} />;
  if (action !== "undo") return null;
  return (
    <ConfirmWindow title="Deshacer la entrega" confirmLabel="Deshacer la entrega" busyLabel="Guardando…" busy={busy} onClose={onClose} onConfirm={onUndo}>
      <p>La orden de {order.client_name || "este cliente"} vuelve a Para entregar y se borra quién la recibió.</p>
    </ConfirmWindow>
  );
}
