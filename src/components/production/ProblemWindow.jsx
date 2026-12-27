// Says what is wrong with one file of Producción, with a photo or a file that shows it (ADR 0018). Mount it to open it.
// - designer: the name of whoever designed the order, if it is known. onConfirm(problem, fileIds): when what goes with it is uploaded.
import { useState } from "react";
import { useFileDraft } from "../../hooks/useFileDraft";
import { uploadProblemFile } from "../../services/productionService";
import { getFileModeError, shortenFileName } from "../../utils/fileValidation";
import { validateOrderAssetSize } from "../../utils/uploadOrderAsset";
import DraftFiles from "../requests/DraftFiles";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = ["Súbelo de nuevo, está mal", "El archivo no abre", "La medida está mal", "Se ve con mala calidad", "No es de este departamento"];
const FILES = {
  max: 4,
  tooMany: "Agrega hasta 4 archivos.",
  check: (file) => getFileModeError(file, "attachment") || validateOrderAssetSize({ bucket: "order-docs", file }) || "",
};

export default function ProblemWindow({ item, designer = "", busy = false, onConfirm, onClose }) {
  const { order } = item.order;
  const draft = useFileDraft(FILES);
  const [uploading, setUploading] = useState(false);
  const isSending = busy || uploading;
  const send = async (reason) => {
    setUploading(true);
    const { fileIds, problem } = await draft.upload((file, onProgress) => uploadProblemFile(order.id, file, onProgress));
    if (!problem) await onConfirm(reason, fileIds);
    setUploading(false);
  };
  return (
    <ReasonWindow
      order={order}
      title="El archivo está mal"
      question={`¿Qué hay que corregir en ${shortenFileName(item.name)}?`}
      reasons={REASONS}
      placeholder="Escríbele a Diseño qué está mal"
      onPaste={draft.onPaste}
      extra={<DraftFiles draft={draft} kind="evidence" addLabel="Agregar foto o archivo" disabled={isSending} />}
      hint={`${order.designer_id ? `Le llega a ${designer || "Diseño"} y le suena hasta que lo conteste.` : "Ventas y Administración reciben un aviso."} Este archivo espera en Por hacer; los demás siguen.`}
      confirmLabel={order.designer_id ? "Enviar a Diseño" : "Avisar"}
      busyLabel="Enviando…"
      stage="production"
      busy={isSending}
      onClose={onClose}
      onConfirm={send}
    />
  );
}
