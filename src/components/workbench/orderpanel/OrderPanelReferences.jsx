// The images the client sent, as a row of the panel's list; its button opens them all in large.
import { useState } from "react";
import { getFileNameFromUrl } from "../../../utils/constants";
import { getReferenceImages } from "../../../utils/orderAssets";
import OrderFileThumbnail from "../../orders/OrderFileThumbnail";
import BoardWindow from "../BoardWindow";

const TITLE = "Referencias del cliente";

export default function OrderPanelReferences({ order }) {
  const [isOpen, setIsOpen] = useState(false);
  const images = getReferenceImages(order);
  if (!images.length) return null;
  const pictures = images.map((url) => <OrderFileThumbnail key={url} url={url} name={getFileNameFromUrl(url)} />);
  return (
    <div className="sp-refs">
      <b>{TITLE}</b>
      <span aria-hidden="true">{pictures}</span>
      <button type="button" className="sp-soft" onClick={() => setIsOpen(true)}>{images.length === 1 ? "Ver" : `Ver las ${images.length}`}</button>
      {isOpen && (
        <BoardWindow title={TITLE} wide onTop onClose={() => setIsOpen(false)}>
          <div className="sp-gallery">{pictures}</div>
        </BoardWindow>
      )}
    </div>
  );
}
