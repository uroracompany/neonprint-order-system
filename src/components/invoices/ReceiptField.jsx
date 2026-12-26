// The proof of a transfer, when the client pays by WhatsApp. It uploads as soon as it is chosen.
// - reference: the image it has. onUpload(file, onProgress) answers "" or why it could not be saved.
import { useRef, useState } from "react";
import { validateImage } from "../../utils/imageValidation";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import UploadProgress from "../workbench/orderforms/UploadProgress";

export default function ReceiptField({ reference, onUpload, onRemove, onBusyChange, disabled = false }) {
  const inputRef = useRef(null);
  const [sending, setSending] = useState(null);
  const [error, setError] = useState("");

  const choose = async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file || sending) return;
    const check = await validateImage(file);
    setError(check.isValid ? "" : check.error);
    if (!check.isValid) return;
    onBusyChange(true);
    setSending({ file, progress: null });
    const problem = await onUpload(file, (progress) => setSending({ file, progress }));
    setSending(null);
    setError(problem);
    onBusyChange(false);
  };

  return (
    <div className="bw-field iv-wide">
      <span className="bw-label">Comprobante de la transferencia (opcional)</span>
      <input ref={inputRef} type="file" accept="image/*" hidden aria-label="Elegir el comprobante" onChange={choose} />
      {sending && <UploadProgress name={sending.file.name} size={sending.file.size} progress={sending.progress} />}
      {!sending && reference && <OrderVoucherPreview order={{ preview_image: reference }} title="Comprobante de la transferencia" className="op-voucher iv-receipt" bare />}
      {error && <BoardNote>{error}</BoardNote>}
      {!sending && (
        <div className="iv-buttons">
          <button type="button" className="op-button is-soft" disabled={disabled} onClick={() => inputRef.current.click()}>
            <BoardIcon name={reference ? "refresh" : "upload"} size={16} />{reference ? "Reemplazar comprobante" : "Subir comprobante"}
          </button>
          {reference && <button type="button" className="op-button" disabled={disabled} onClick={onRemove}>Quitar</button>}
        </div>
      )}
    </div>
  );
}
