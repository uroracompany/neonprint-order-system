// The Voucher of the order: where it is put, or the image with the button that changes it. It is saved as soon as it is chosen.
import { useEffect, useState } from "react";
import { validateImage } from "../../utils/imageValidation";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import DropField from "../workbench/orderforms/DropField";
import UploadProgress from "../workbench/orderforms/UploadProgress";
import OrderPanelPart from "../workbench/orderpanel/OrderPanelPart";

// `onSave(file, onProgress)` answers "" or why it could not be saved. `active`: what is dropped or pasted in the window is for it.
export default function DesignerOrderVoucher({ order, editable, active, onSave, partRef }) {
  // { url, file, progress } of the image that is on its way
  const [sending, setSending] = useState(null);
  const [error, setError] = useState("");
  const sendingUrl = sending?.url;
  useEffect(() => (sendingUrl ? () => URL.revokeObjectURL(sendingUrl) : undefined), [sendingUrl]);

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
  };

  const renderSaved = (openFiles) => (
    <div className="sp-box">
      <OrderVoucherPreview
        order={order}
        title="Voucher de la orden"
        className="sp-voucher"
        extraAction={openFiles && <button type="button" className="sp-soft" onClick={openFiles}>Cambiar</button>}
      />
    </div>
  );
  const hasVoucher = Boolean(order.preview_image);

  let content = hasVoucher ? renderSaved(null) : <p className="bw-muted">Sin voucher.</p>;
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
    content = <DropField kind="voucher" wholeWindow={active} chosen={hasVoucher ? renderSaved : null} onFiles={choose} />;
  }

  return (
    <OrderPanelPart ref={partRef} title="Voucher">
      {content}
      {error && <BoardNote>{error}</BoardNote>}
    </OrderPanelPart>
  );
}
