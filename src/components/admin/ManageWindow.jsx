// "Administrar": what is not the work of any role, over an order that is being worked. `view`: presentAdminOrder; the rest, as in
// ManageList.
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import ManageList from "./ManageList";

export default function ManageWindow({ view, onClose, ...list }) {
  return (
    <BoardWindow title="Administrar la orden" stage={view.stage} busy={list.busy} onClose={onClose}>
      <OrderSummaryRow order={view.order} />
      <ManageList {...list} />
    </BoardWindow>
  );
}
