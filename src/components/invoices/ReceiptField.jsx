// The photo of what the client paid by WhatsApp. It uploads as soon as it is chosen, dropped or pasted.
// - reference: the image it has. onUpload(file, onProgress) answers { receipt } or { problem }; onChange(receipt) gets it.
import { useRef, useState } from "react";
import { validateImage } from "../../utils/imageValidation";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DropField from "../workbench/orderforms/DropField";
import UploadProgress from "../workbench/orderforms/UploadProgress";

export default function ReceiptField({ reference, onUpload, onChange, onBusyChange, disabled = false }) {
  const pickerRef = useRef(null);
  const [sending, setSending] = useState(null);
  const [error, setError] = useState("");

  const choose = async ([file]) => {
    if (!file || sending) return;
    const check = await validateImage(file);
    setError(check.isValid ? "" : check.error);
    if (!check.isValid) return;
    onBusyChange(true);
    setSending({ file, progress: null });
    const { problem = "", receipt } = await onUpload(file, (progress) => setSending({ file, progress }));
    setSending(null);
    setError(problem);
    if (receipt) onChange(receipt);
    onBusyChange(false);
  };
  const saved = reference && <OrderVoucherPreview order={{ preview_image: reference }} title="Comprobante de pago" className="op-voucher iv-receipt" bare />;

  return (
    <div className="bw-field iv-wide">
      <span className="bw-label">Foto del comprobante de pago</span>
      {sending
        ? <UploadProgress name={sending.file.name} size={sending.file.size} progress={sending.progress} />
        : <DropField kind="receipt" low disabled={disabled} takesPaste={!reference} chosen={reference ? () => saved : null} pickerRef={pickerRef} onFiles={choose} />}
      {error && <BoardNote>{error}</BoardNote>}
      {!sending && reference && (
        <div className="iv-buttons">
          <button type="button" className="op-button is-soft" disabled={disabled} onClick={() => pickerRef.current?.click()}>
            <BoardIcon name="refresh" size={16} />Reemplazar comprobante
          </button>
        </div>
      )}
    </div>
  );
}
