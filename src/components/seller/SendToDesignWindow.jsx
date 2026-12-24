// Sends an order to Diseño from its card, or right after creating it (`justCreated`). Mount it to open it.
import { getOrderCode } from "../../utils/orderStage";
import BoardWindow from "../workbench/BoardWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DesignerPicker from "./DesignerPicker";
import "./SellerWindows.css";

export default function SendToDesignWindow({ order, actor, justCreated = false, onClose, onSend, sending }) {
  return (
    <BoardWindow
      title={justCreated ? "Orden creada" : "Enviar a Diseño"}
      subtitle={<><span className="ob-code">{getOrderCode(order)}</span> · {order.client_name || "Sin cliente"}</>}
      lead={justCreated && <span className="sw-done"><BoardIcon name="check" strokeWidth={3} /></span>}
      stage="sales"
      busy={sending}
      onClose={onClose}
      footer={(
        <DesignerPicker
          order={order}
          actor={actor}
          backLabel={justCreated ? "Enviar luego" : "Volver"}
          onBack={onClose}
          onSend={onSend}
          sending={sending}
        />
      )}
    />
  );
}
