// Images of an order, all in large. `images`: [{ url, name }]. Mount it to open it.
import OrderFileThumbnail from "../../orders/OrderFileThumbnail";
import BoardWindow from "../BoardWindow";

export default function ImagesWindow({ title, images, onClose }) {
  return (
    <BoardWindow title={title} wide onClose={onClose}>
      <div className="op-gallery">
        {images.map(({ url, name }) => <OrderFileThumbnail key={url} url={url} name={name} />)}
      </div>
    </BoardWindow>
  );
}
