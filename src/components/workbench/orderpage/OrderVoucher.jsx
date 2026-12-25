// The Voucher inside its card: the image, which opens whole when pressed, or its empty frame with `empty`.
import OrderVoucherPreview from "../../orders/OrderVoucherPreview";
import BoardIcon from "../orderboard/BoardIcon";

export default function OrderVoucher({ order, empty = "Sin voucher" }) {
  if (order.preview_image) return <OrderVoucherPreview order={order} className="op-voucher" bare />;
  return <div className="op-empty"><BoardIcon name="image" size={26} /><p>{empty}</p></div>;
}
