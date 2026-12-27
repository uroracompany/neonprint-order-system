// Who receives the order in Entrega, asked when its last file is ready. `item`: that file; `returned`: what Entrega had sent back
// of its order, which goes back to the same person.
import { AssignModal } from "../ui/AssignModal";

export default function LastFileWindow({ item, returned, busy, onClose, onConfirm }) {
  const { order } = item.order;
  return (
    <AssignModal
      open
      order={order}
      role="delivery"
      filterActive
      defaultUserId={order.delivery_id || ""}
      lockedDeliveryId={returned?.returning_delivery_id || ""}
      description="Era lo último de la orden: al marcarlo listo, pasa a Entrega."
      loading={busy}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
