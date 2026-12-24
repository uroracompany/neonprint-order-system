// The Voucher in the form of an order: where it is put, or the chosen image with the button that changes it.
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
  let chosen = null;
  if (file) chosen = { picture: <FilePicture file={file} />, name: file.name, detail: formatFileSize(file.size) };
  else if (savedUrl) {
    chosen = {
      picture: <OrderFileThumbnail className="of-picture" url={savedUrl} name="voucher.png" />,
      name: "Voucher de la orden",
      detail: "Guardado",
    };
  }

  return (
    <div className="bw-field" role="group" aria-labelledby={labelId}>
      <span className="bw-label" id={labelId}>Voucher</span>
      <DropField
        mode="image"
        icon="image"
        label="Pega, arrastra o elige la imagen"
        hint="JPG, PNG o WebP, hasta 10 MB"
        disabled={disabled}
        pasteAnywhere
        chosen={chosen}
        onFiles={choose}
      />
      {error && <BoardNote>{error}</BoardNote>}
    </div>
  );
}
