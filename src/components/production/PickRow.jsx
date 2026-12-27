// One file that waits for its printer, in a line: one touch picks it, or lets it go. `isPicked`; `busy`: it is being sent.
import NewOrderBadge from "../orders/NewOrderBadge";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { OrderMenu } from "../workbench/orderboard/OrderActions";
import OrderMarks from "../workbench/orderboard/OrderMarks";
import WorkArt from "./WorkArt";
import WorkTags from "./WorkTags";
import "./ShareBoard.css";

const MENU = [
  { key: "view", label: "Ver archivo", icon: "eye" },
  { key: "download", label: "Descargar", icon: "download" },
  { key: "problem", label: "El archivo está mal", icon: "alert" },
];

export default function PickRow({ item, thumbnails, isPicked, busy, onPick, onAction }) {
  const { order } = item;
  return (
    <li className="pw-pick" data-picked={isPicked || undefined} aria-busy={busy || undefined}>
      <button type="button" className="pw-pick__button" aria-pressed={isPicked} aria-label={`Elegir ${item.name}`} disabled={busy || item.isBlocked} onClick={onPick} />
      <i className="pw-pick__check">{isPicked && <BoardIcon name="check" size={15} strokeWidth={3.4} />}</i>
      <span className="pw-art"><WorkArt file={item.file} thumbnails={thumbnails} /></span>
      <div className="pw-pick__copy">
        <span className="ob-card__meta">
          <span className="ob-code">{order.code}</span>{item.place && ` · ${item.place}`}
          <OrderMarks view={order} />
          {item.isNew && <NewOrderBadge at={item.arrivedAt} />}
        </span>
        <b className="pw-card__name" title={item.name}>{item.name}</b>
        <span className="pw-card__client">{order.client}</span>
      </div>
      <WorkTags item={item} />
      <OrderMenu items={MENU} name={item.name} onAction={(action) => onAction(action.key, item)} />
    </li>
  );
}
