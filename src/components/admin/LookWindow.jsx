// In what an order is, for whoever asks: the sentence, its steps and who has it, with the message for the client ready to send.
// `view`: presentAdminOrder. invoice: the one of the order, or null.
import { useMemo } from "react";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { describePayment, getTellAction } from "../../utils/adminOrderView";
import { getHandoverFiles } from "../../utils/deliveryOrderView";
import { HandoverStrip } from "../delivery/HandoverFiles";
import BoardWindow from "../workbench/BoardWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderSteps from "../workbench/orderpage/OrderSteps";
import "../workbench/orderpage/OrderPage.css";
import AdminTiles from "./AdminTiles";
import "./Admin.css";

export default function LookWindow({ view, invoice, onOpen, onClose }) {
  const { order } = view;
  const files = useMemo(() => getHandoverFiles(order).slice(0, 1), [order]);
  const thumbnails = useProductionThumbnails(useMemo(() => files.map(({ file }) => file.order_file_id).filter(Boolean), [files]));
  const tell = getTellAction(view);
  return (
    <BoardWindow
      title={view.client}
      stage={view.stage}
      wide
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          {tell && <a className="bw-button bw-button--soft" href={tell.href} target="_blank" rel="noopener noreferrer"><BoardIcon name="whatsapp" size={17} />{tell.label}</a>}
          <button type="button" className="bw-button" onClick={() => onOpen(order)}>Abrir la orden</button>
        </div>
      )}
    >
      <div className="ad-look">
        {files.length > 0 && <HandoverStrip files={files} thumbnails={thumbnails} />}
        <div>
          <span className="ob-code">Orden {view.code}</span>
          <p>{view.answer}</p>
          {view.deadline && <small className={view.delivery.late ? "is-late" : undefined}>{view.deadline}</small>}
        </div>
      </div>
      <OrderSteps order={order} />
      <AdminTiles
        tiles={[
          { label: view.step === "done" ? "La entregó" : "La tiene", value: view.holder.name },
          { label: "Pago", value: describePayment(view, invoice), alert: view.owes },
          { label: "Trabajo", value: view.work || "Sin descripción" },
        ]}
      />
    </BoardWindow>
  );
}
