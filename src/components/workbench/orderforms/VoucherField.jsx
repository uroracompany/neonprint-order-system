// The Voucher in the form of an order: where it is put, or the chosen image with the button that changes it. It takes all the
// height of its side.
// - file: the image chosen now. savedUrl: the one the order already has.
import { useId, useState } from "react";
import { validateImage } from "../../../utils/imageValidation";
import { formatFileSize } from "../../../utils/uploadOrderAsset";
import OrderFileThumbnail from "../../orders/OrderFileThumbnail";
import BoardNote from "../BoardNote";
import DropField from "./DropField";
import FilePicture from "./FilePicture";

export default function VoucherField({ file, savedUrl = "", disabled = false, onChange }) {
  const labelId = useId();
  const [error, setError] = useState("");

  const choose = async ([next]) => {
    if (!next) return;
    const check = await validateImage(next);
    setError(check.isValid ? "" : check.error);
    if (check.isValid) onChange(next);
  };
  const renderChosen = (openFiles) => (
    <div className="of-voucher__chosen">
      {file ? <FilePicture file={file} /> : <OrderFileThumbnail className="of-picture" url={savedUrl} name="voucher.png" />}
      <div>
        <span>
          <b>{file ? file.name : "Voucher de la orden"}</b>
          <small>{file ? formatFileSize(file.size) : "Guardado"}</small>
        </span>
        <button type="button" className="of-soft" disabled={disabled} onClick={openFiles}>Cambiar</button>
      </div>
    </div>
  );

  return (
    <div className="bw-field of-voucher" role="group" aria-labelledby={labelId}>
      <span className="bw-label" id={labelId}>Voucher</span>
      <DropField kind="voucher" wholeWindow disabled={disabled} chosen={file || savedUrl ? renderChosen : null} onFiles={choose} />
      {error && <BoardNote>{error}</BoardNote>}
    </div>
  );
}
