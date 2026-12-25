// The images the client sent, if there are any: a row of the client's card whose link opens them all in large.
import { useState } from "react";
import { getFileNameFromUrl } from "../../../utils/constants";
import { getReferenceImages } from "../../../utils/orderAssets";
import OrderFileThumbnail from "../../orders/OrderFileThumbnail";
import BoardWindow from "../BoardWindow";

export default function OrderReferences({ order }) {
  const [isOpen, setIsOpen] = useState(false);
  const images = getReferenceImages(order);
  if (!images.length) return null;
  return (
    <div>
      <dt>Referencias</dt>
      <dd>
        <button type="button" className="op-link" onClick={() => setIsOpen(true)}>{images.length === 1 ? "Ver la imagen" : `Ver las ${images.length}`}</button>
        {isOpen && (
          <BoardWindow title="Referencias del cliente" wide onClose={() => setIsOpen(false)}>
            <div className="op-gallery">
              {images.map((url) => <OrderFileThumbnail key={url} url={url} name={getFileNameFromUrl(url)} />)}
            </div>
          </BoardWindow>
        )}
      </dd>
    </div>
  );
}
