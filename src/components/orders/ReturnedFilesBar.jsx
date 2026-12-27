// The files that Producción sent back and nobody has looked at yet, over any page of whoever designs. It cannot be closed: it goes
// away when the file is replaced or answered (ADR 0018). `openId`: the order that is open, which already says it. `onOpen(order)`.
import { shortenFileName } from "../../utils/fileValidation";
import { getOrderCode, getReturnedFiles } from "../../utils/orderStage";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./ReturnedFilesBar.css";

export default function ReturnedFilesBar({ orders, openId = null, onOpen }) {
  const waiting = orders.flatMap((order) => (order.id === openId ? [] : getReturnedFiles(order).map((file) => ({ order, file }))));
  if (!waiting.length) return null;
  const [{ order, file }] = waiting;
  return (
    <div className="ob-root rf-bar" role="alert">
      <BoardIcon name="alert" size={24} strokeWidth={2.2} />
      <div>
        <b>{waiting.length === 1 ? "Producción te devolvió un archivo" : `Producción te devolvió ${waiting.length} archivos`}</b>
        <p><span>{getOrderCode(order)} · {shortenFileName(file.public_label || file.filename, 32)}:</span> {file.problem}</p>
      </div>
      <button type="button" onClick={() => onOpen(order)}>Ver y corregir</button>
    </div>
  );
}
