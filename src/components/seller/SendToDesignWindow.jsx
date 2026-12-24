// Sends an order to Diseño from its card or from the notice of a new order. Mount it to open it.
import { getOrderCode } from "../../utils/orderStage";
import BoardWindow from "../workbench/BoardWindow";
import DesignerPicker from "./DesignerPicker";
import "./SellerWindows.css";

export default function SendToDesignWindow({ order, actor, onClose, onSend, sending }) {
  return (
    <BoardWindow
      title="Enviar a Diseño"
      subtitle={<><span className="ob-code">{getOrderCode(order)}</span> · {order.client_name || "Sin cliente"}</>}
      stage="sales"
      busy={sending}
      onClose={onClose}
      footer={(
        <DesignerPicker
          order={order}
          actor={actor}
          onBack={onClose}
          onSend={onSend}
          sending={sending}
        />
      )}
    />
  );
}
