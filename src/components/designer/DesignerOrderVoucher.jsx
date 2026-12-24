// The Voucher of the order: where it is put, or the image with the button that changes it. It is saved as soon as it is chosen.
import { useEffect, useRef, useState } from "react";
import { FILE_UPLOAD_ACCEPT } from "../../utils/fileValidation";
import { validateImage } from "../../utils/imageValidation";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import DropField from "../workbench/orderforms/DropField";
import OrderPanelPart from "../workbench/orderpanel/OrderPanelPart";

// `onSave(file, onProgress)` answers "" or why it could not be saved.
export default function DesignerOrderVoucher({ order, editable, onSave, partRef }) {
  const inputRef = useRef(null);
  // { url, progress } of the image that is on its way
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
    setSending({ url, progress: null });
    const problem = await onSave(file, (progress) => setSending({ url, progress }));
    setSending(null);
    setError(problem);
  };

  let content = <p className="bw-muted">Sin voucher.</p>;
  if (sending) {
    content = (
      <div className="sp-box sp-sending" role="status">
        <img src={sending.url} alt="" />
        <b>Guardando el voucher{Number.isFinite(sending.progress) ? ` · ${sending.progress}%` : "…"}</b>
      </div>
    );
  } else if (order.preview_image) {
    content = (
      <div className="sp-box">
        <OrderVoucherPreview
          order={order}
          title="Voucher de la orden"
          className="sp-voucher"
          extraAction={editable && <button type="button" className="sp-soft" onClick={() => inputRef.current?.click()}>Cambiar</button>}
        />
      </div>
    );
  } else if (editable) {
    content = <DropField mode="image" icon="image" label="Pega, arrastra o elige la imagen" hint="JPG, PNG o WebP, hasta 10 MB" pasteAnywhere onFiles={choose} />;
  }

  return (
    <OrderPanelPart ref={partRef} title="Voucher">
      {content}
      {error && <BoardNote>{error}</BoardNote>}
      {editable && (
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={FILE_UPLOAD_ACCEPT.image}
          aria-label="Cambiar el voucher"
          onChange={(event) => {
            const files = [...event.target.files];
            event.target.value = "";
            void choose(files);
          }}
        />
      )}
    </OrderPanelPart>
  );
}
