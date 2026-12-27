// Which order a window is about: its client and its number. `children`: what goes at the end, such as its pictures.
import { getOrderCode } from "../../utils/orderStage";
import { PersonLabel } from "../workbench/PersonOption";

export default function OrderSummaryRow({ order, children }) {
  return (
    <div className="bw-chosen">
      <PersonLabel name={order.client_name || "Sin cliente"} detail={<span className="ob-code">Orden {getOrderCode(order)}</span>} />
      {children}
    </div>
  );
}
