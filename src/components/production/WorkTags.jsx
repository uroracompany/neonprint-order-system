// Labels of one file that waits for its printer: when it is delivered, what it is and what has to be known before sending it.
import { isTypeMissing } from "../../utils/productionWork";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./WorkCard.css";

export function WorkTag({ tone, icon, children }) {
  return <span className="pw-tag" data-kind={tone}>{icon && <BoardIcon name={icon} size={15} strokeWidth={2.1} />}{children}</span>;
}

export default function WorkTags({ item }) {
  const { order, type } = item;
  return (
    <div className="pw-tags">
      <WorkTag tone={order.delivery.late ? "late" : item.isToday ? "today" : undefined}>
        Entrega {order.delivery.label}{order.delivery.late && <span className="ob-sr-only"> (atrasada)</span>}
      </WorkTag>
      {item.problem && <WorkTag tone="late">Espera a Diseño</WorkTag>}
      {item.stop && <WorkTag tone="today">Parado: {item.stop.reason}</WorkTag>}
      {item.returned && <WorkTag tone="late">Devuelta por Entrega</WorkTag>}
      {item.isBlocked && <WorkTag tone="late">Bloqueada</WorkTag>}
      {item.isChanged && <OrderReviewBadge />}
      {type && <WorkTag tone="kind" icon={type.code}>{type.label}</WorkTag>}
      {isTypeMissing(item) && <WorkTag tone="today">Sin tipo</WorkTag>}
      {item.materials && <WorkTag>{item.materials}</WorkTag>}
    </div>
  );
}
