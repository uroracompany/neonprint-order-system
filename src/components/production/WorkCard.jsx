// One file of Producción as a card: its picture, whose it is and what to do with it. `children`: what goes instead of its
// two buttons, for whoever shares the work; one that waits for Diseño has neither. `busy`: this file is being saved; `downloading`: its link is being prepared.
import { STEP, getStepAction } from "../../utils/productionWork";
import NewOrderBadge from "../orders/NewOrderBadge";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import WorkArt from "./WorkArt";
import WorkTags from "./WorkTags";
import "../workbench/orderboard/OrderBoard.css";
import "../workbench/orderpage/OrderPage.css";
import "./WorkCard.css";

export default function WorkCard({ item, thumbnails, showPrinter, isMoved = false, busy = false, downloading = false, onAction, children }) {
  const { order } = item;
  return (
    <article className={`ob-card pw-card${isMoved ? " is-moved" : ""}`} data-stage="production" data-item-id={item.id}>
      <div className="pw-card__top">
        <span className="pw-art"><WorkArt file={item.file} thumbnails={thumbnails} /></span>
        <div className="pw-card__copy">
          <button type="button" className="ob-card__open" onClick={() => onAction("view", item)}>
            <span className="ob-card__meta">
              <span className="ob-sr-only">Ver</span>{" "}
              <span className="ob-code">{order.code}</span>{item.place && ` · ${item.place}`}
              {order.urgent && <span className="ob-urgent">911</span>}
              {item.isNew && <NewOrderBadge at={item.arrivedAt} />}
            </span>
            <span className="pw-card__name" title={item.name}>{item.name}</span>
          </button>
          <span className="pw-card__client">{order.client}</span>
        </div>
      </div>
      <WorkTags item={item} showPrinter={showPrinter} />
      {(item.problem || item.answer) && <p className="pw-card__note" data-kind={item.problem ? "problem" : "answer"}>{item.problem || `Diseño: ${item.answer}`}</p>}
      {item.problem ? (
        <button type="button" className="op-button" disabled={busy} onClick={() => onAction("withdraw", item)}>{busy ? "Guardando…" : "Ya se resolvió"}</button>
      ) : children || (
        <>
          <div className="pw-card__buttons">
            <button type="button" className="ob-quick__button ob-quick__button--file" aria-label={`Descargar ${item.name}`} disabled={downloading} onClick={() => onAction("download", item)}>
              <BoardIcon name="download" />{downloading ? "Preparando…" : "Descargar"}
            </button>
            <button
              type="button"
              className="ob-primary"
              disabled={busy || item.isBlocked}
              title={item.isBlocked ? "Administración bloqueó esta orden" : undefined}
              onClick={() => onAction("next", item)}
            >
              {busy ? "Guardando…" : getStepAction(item.step)}
            </button>
          </div>
          {!item.isBlocked && item.isOpen && item.step !== STEP.DONE && (
            <button type="button" className="op-link pw-card__wrong" disabled={busy} aria-label={`${item.name} está mal: avisar a Diseño`} onClick={() => onAction("problem", item)}>El archivo está mal</button>
          )}
        </>
      )}
    </article>
  );
}
