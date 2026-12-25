// The Voucher of the order: where it is put, or the image. It is saved as soon as it is chosen, also if the person leaves.
import { useRef } from "react";
import { useKeptState } from "../../hooks/useKeptState";
import { validateImage } from "../../utils/imageValidation";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DropField from "../workbench/orderforms/DropField";
import UploadProgress from "../workbench/orderforms/UploadProgress";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

// `onSave(file, onProgress)` answers "" or why it could not be saved.
export default function DesignerOrderVoucher({ order, editable, onSave, partRef }) {
  const pickerRef = useRef(null);
  // { url, file, progress } of the image that is on its way
  const [sending, setSending] = useKeptState(`${order.id}/voucher-sending`, null);
  const [error, setError] = useKeptState(`${order.id}/voucher-error`, "");
  const hasVoucher = Boolean(order.preview_image);

  const choose = async ([file]) => {
    if (!file || sending) return;
    setError("");
    const check = await validateImage(file);
    if (!check.isValid) {
      setError(check.error);
      return;
    }
    const url = URL.createObjectURL(file);
    setSending({ url, file, progress: null });
    const problem = await onSave(file, (progress) => setSending({ url, file, progress }));
    setSending(null);
    setError(problem);
    URL.revokeObjectURL(url);
  };

  const saved = <OrderVoucherPreview order={order} className="op-voucher" bare />;
  let content = hasVoucher ? saved : <p className="bw-muted">Sin voucher.</p>;
  if (sending) {
    content = (
      <UploadProgress
        picture={<img className="of-upload__picture" src={sending.url} alt="" />}
        name={sending.file.name}
        size={sending.file.size}
        progress={sending.progress}
      />
    );
  } else if (editable) {
    content = (
      <DropField kind="voucher" wholeWindow takesPaste={!hasVoucher} chosen={hasVoucher ? () => saved : null} pickerRef={pickerRef} onFiles={choose} />
    );
  }

  return (
    <OrderPageCard
      ref={partRef}
      title="Voucher"
      aside={hasVoucher && editable && !sending && (
        <button type="button" className="op-button is-soft" aria-label="Reemplazar voucher" onClick={() => pickerRef.current.click()}>
          <BoardIcon name="refresh" size={15} />Reemplazar
        </button>
      )}
    >
      {content}
      {error && <BoardNote>{error}</BoardNote>}
    </OrderPageCard>
  );
}
