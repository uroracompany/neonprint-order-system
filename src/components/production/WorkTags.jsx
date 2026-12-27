// Labels of one file: when it is delivered, what it is made with and what has to be known before starting.
// `showPrinter`: the list has more than one printer. `short`: only what helps to share it.
import { isTypeMissing } from "../../utils/productionWork";
import ExpressTag from "../express/ExpressTag";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./WorkCard.css";

export function WorkTag({ tone, icon, children }) {
  return <span className="pw-tag" data-kind={tone}>{icon && <BoardIcon name={icon} size={15} strokeWidth={2.1} />}{children}</span>;
}

export default function WorkTags({ item, showPrinter = false, short = false }) {
  const { order, type, printer } = item;
  const kind = printer ? showPrinter && printer.name : type?.label;
  return (
    <div className="pw-tags">
      {order.order.express && <ExpressTag />}
      <WorkTag tone={order.delivery.late ? "late" : item.isToday ? "today" : undefined}>
        Entrega {order.delivery.label}{order.delivery.late && <span className="ob-sr-only"> (atrasada)</span>}
      </WorkTag>
      {item.problem && <WorkTag tone="late">Espera a Diseño</WorkTag>}
      {item.returned && <WorkTag tone="late">Devuelta por Entrega</WorkTag>}
      {item.isBlocked && <WorkTag tone="late">Bloqueada</WorkTag>}
      {item.isChanged && <OrderReviewBadge />}
      {!short && kind && <WorkTag tone="kind" icon={type?.code}>{kind}</WorkTag>}
      {!short && isTypeMissing(item) && <WorkTag tone="today">Sin tipo</WorkTag>}
      {item.by && <WorkTag icon="user">{item.by}</WorkTag>}
      {item.materials && <WorkTag>{item.materials}</WorkTag>}
    </div>
  );
}
