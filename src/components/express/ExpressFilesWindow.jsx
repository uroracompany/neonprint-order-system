// The files that an express order still needs, one box for each product. `missing`: getMissingExpressFiles.
// - onSave([{ position, file }]): they upload after the window closes.
import { useState } from "react";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import PickedFile from "./PickedFile";

export default function ExpressFilesWindow({ order, missing, onClose, onSave }) {
  const [files, setFiles] = useState({});
  const chosen = missing.filter(({ position }) => files[position]).map(({ position }) => ({ position, file: files[position] }));
  const isOne = missing.length === 1;
  return (
    <BoardWindow
      title={isOne ? "Subir archivo" : "Subir archivos"}
      stage="design"
      closeOnBackdrop={!chosen.length}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={!chosen.length} onClick={() => onSave(chosen)}>{chosen.length > 1 ? "Guardar archivos" : "Guardar archivo"}</button>
        </div>
      )}
    >
      <OrderSummaryRow order={order} />
      {missing.map(({ position, name, place }) => (
        <PickedFile key={position} kind="file" label={`${name} · ${place}`} file={files[position]} onChange={(file) => setFiles((current) => ({ ...current, [position]: file }))} />
      ))}
    </BoardWindow>
  );
}
