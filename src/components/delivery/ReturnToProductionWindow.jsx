// Sends back to Producción the works that have to be made again. Mount it to open it; `onConfirm(fileIds, reason)`.
// `files`: getHandoverFiles; `thumbnails`: useProductionThumbnails.
import { useId, useState } from "react";
import WorkArt from "../production/WorkArt";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import "../production/WorkCard.css";
import "./Delivery.css";

const REASONS = ["Salió manchado", "Mal cortado", "Faltan piezas"];

export default function ReturnToProductionWindow({ order, files, thumbnails, busy = false, onClose, onConfirm }) {
  const labelId = useId();
  // With only one there is nothing to choose.
  const [chosen, setChosen] = useState(() => (files.length === 1 ? [files[0].id] : []));
  const toggle = (id) => setChosen((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));
  return (
    <ReasonWindow
      order={order}
      title="Devolver a Producción"
      question="¿Qué pasó?"
      reasons={REASONS}
      hint="Lo corrige quien lo hizo, y la orden vuelve a tu lista cuando esté lista."
      confirmLabel="Devolver"
      busyLabel="Devolviendo…"
      stage="production"
      onTop
      isReady={chosen.length > 0}
      busy={busy}
      onClose={onClose}
      onConfirm={(reason) => onConfirm(chosen, reason)}
    >
      <div className="bw-field">
        <span className="bw-label" id={labelId}>¿Qué trabajo hay que repetir?</span>
        <div className="dl-pick" role="group" aria-labelledby={labelId}>
          {files.map(({ id, name, place, file }) => (
            <button key={id} type="button" className={chosen.includes(id) ? "is-selected" : ""} aria-pressed={chosen.includes(id)} disabled={busy} onClick={() => toggle(id)}>
              <span className="pw-art"><WorkArt file={file} thumbnails={thumbnails} /></span>
              <span><b>{name}</b>{place && <small>{place}</small>}</span>
              <span className="po-mark" aria-hidden="true"><BoardIcon name="check" size={14} strokeWidth={3.6} /></span>
            </button>
          ))}
        </div>
      </div>
    </ReasonWindow>
  );
}
