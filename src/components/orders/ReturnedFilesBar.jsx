// The files that Producción sent back, over the page of whoever designs them. It can be closed, because they may be with a client:
// the order stays marked in the list, and rings, until it is answered (ADR 0018). `files`: `shown` of useReturnedFiles.
import { shortenFileName } from "../../utils/fileValidation";
import { getOrderCode } from "../../utils/orderStage";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./ReturnedFilesBar.css";

export default function ReturnedFilesBar({ files, onOpen, onClose }) {
  if (!files.length) return null;
  const [{ order, file }] = files;
  return (
    <div className="ob-root rf-bar" role="alert">
      <BoardIcon name="bell" size={24} strokeWidth={2.2} />
      <div>
        <b>{files.length === 1 ? "Producción te devolvió un archivo" : `Producción te devolvió ${files.length} archivos`}</b>
        <p><span>{getOrderCode(order)} · {shortenFileName(file.public_label || file.filename, 32)}:</span> {file.problem}</p>
      </div>
      <button type="button" className="rf-bar__open" onClick={() => onOpen(order)}>Ver y corregir</button>
      <button type="button" className="rf-bar__close" aria-label="Cerrar el aviso" onClick={onClose}><BoardIcon name="close" size={20} strokeWidth={2.4} /></button>
    </div>
  );
}
