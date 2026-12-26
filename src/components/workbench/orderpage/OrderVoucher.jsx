// The Voucher inside its card: the image, which opens whole when pressed, or what `empty` ({ title, hint }) says.
import OrderVoucherPreview from "../../orders/OrderVoucherPreview";
import OrderEmpty from "./OrderEmpty";

export default function OrderVoucher({ order, empty = { title: "Sin voucher" } }) {
  if (order.preview_image) return <OrderVoucherPreview order={order} className="op-voucher" bare />;
  return <OrderEmpty icon="receipt" {...empty} />;
}
