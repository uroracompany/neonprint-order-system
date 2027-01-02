// The photo of what the client paid by WhatsApp. It uploads as soon as it is chosen, dropped or pasted.
// The same field takes the invoice of the other system, with its own `label`, `name` and `kind` (of DropField).
// - reference: the image it has. onUpload(file, onProgress) answers { receipt } or { problem }; onChange(receipt) gets it.
// - takesPaste: what is pasted in the page is for it, while it has no image.
// - sent: the photos of the client that the order already has, [{ id, name, reference }], to choose the receipt without uploading it again.
import { useRef, useState } from "react";
import { validateImage } from "../../utils/imageValidation";
import OrderFileThumbnail from "../orders/OrderFileThumbnail";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DropField from "../workbench/orderforms/DropField";
import UploadProgress from "../workbench/orderforms/UploadProgress";

const NONE = [];

export default function ReceiptField({ reference, onUpload, onChange, onBusyChange, sent = NONE, disabled = false, takesPaste = true, kind = "receipt", label = "Foto del comprobante de pago", name = "Comprobante de pago" }) {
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
  const saved = reference && <OrderVoucherPreview order={{ preview_image: reference }} title={name} className="op-voucher iv-receipt" bare />;

  return (
    <div className="bw-field iv-wide">
      <span className="bw-label">{label}</span>
      {sending
        ? <UploadProgress name={sending.file.name} size={sending.file.size} progress={sending.progress} />
        : <DropField kind={kind} low disabled={disabled} takesPaste={takesPaste && !reference} chosen={reference ? () => saved : null} pickerRef={pickerRef} onFiles={choose} />}
      {error && <BoardNote>{error}</BoardNote>}
      {!sending && !reference && sent.length > 0 && (
        <div className="iv-sent">
          <small>El cliente ya envió {sent.length === 1 ? "esta foto" : "estas fotos"}. Toca la del comprobante para usarla.</small>
          {sent.map((photo) => (
            <button key={photo.id} type="button" aria-label={`Usar ${photo.name}`} disabled={disabled} onClick={() => onChange({ fileId: photo.id, storedUrl: photo.reference })}>
              <OrderFileThumbnail url={photo.reference} name={photo.name} />
            </button>
          ))}
        </div>
      )}
      {!sending && reference && (
        <div className="iv-buttons">
          <button type="button" className="op-button is-soft" disabled={disabled} onClick={() => pickerRef.current?.click()}>
            <BoardIcon name="refresh" size={16} />Reemplazar
          </button>
        </div>
      )}
    </div>
  );
}
