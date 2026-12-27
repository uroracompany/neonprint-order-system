// One file of Producción as a small card: its picture, whose it is, when it is delivered and the one button it needs. The rest is
// in its menu and in its page.
// - label: what goes beside the code; without it, the client. children: what goes instead of its buttons, unless it is held.
// - busy: this file is being saved; downloading: its link is being prepared.
import { STEP, canStopWork, getStepAction, isTypeMissing } from "../../utils/productionWork";
import NewOrderBadge from "../orders/NewOrderBadge";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { OrderMenu } from "../workbench/orderboard/OrderActions";
import OrderMarks from "../workbench/orderboard/OrderMarks";
import WorkArt from "./WorkArt";
import { WorkTag } from "./WorkTags";
import "../workbench/orderboard/OrderBoard.css";
import "./WorkCard.css";

// The one thing that has to be known before touching it.
function getAlert({ problem, isBlocked, stop, returned, answer }) {
  if (isBlocked) return { kind: "wrong", text: "Bloqueada por Administración" };
  if (problem) return { kind: "wrong", text: `Espera a Diseño: ${problem}` };
  if (stop) return { kind: "stop", text: `Parado: ${stop.reason} · ${stop.since}` };
  if (returned) return { kind: "wrong", text: `Devuelta por Entrega: ${returned}` };
  return answer ? { kind: "answer", text: `Diseño: ${answer}` } : null;
}

// What lets it go on when somebody held it; if nobody did, its step.
function getMain(item) {
  if (item.problem) return { key: "withdraw", label: "Ya se resolvió", quiet: true };
  if (item.stop) return { key: "resume", label: "Seguir", quiet: true };
  return { key: "next", label: getStepAction(item.step, { short: true }) };
}

function getMenu(item, downloading) {
  const canStop = canStopWork(item);
  return [
    { key: "view", label: "Ver detalle", icon: "eye" },
    { key: "download", label: downloading ? "Preparando…" : "Descargar", icon: "download", disabled: downloading },
    ...(canStop ? [{ key: "stop", label: "Parar trabajo", icon: "pause" }] : []),
    ...(canStop || item.stop ? [{ key: "problem", label: "El archivo está mal", icon: "alert" }] : []),
  ];
}

export default function WorkCard({ item, thumbnails, label, showPrinter, isMoved = false, busy = false, downloading = false, onAction, children }) {
  const { order, type, printer } = item;
  const alert = getAlert(item);
  const main = getMain(item);
  const kind = printer ? showPrinter && printer.name : type?.shortLabel;
  const own = !item.problem && !item.stop && children;
  return (
    <article className={`ob-card pw-card${isMoved ? " is-moved" : ""}`} data-stage="production" data-item-id={item.id} data-stopped={item.stop ? "" : undefined}>
      <span className="pw-art"><WorkArt file={item.file} thumbnails={thumbnails} /></span>
      <button type="button" className="ob-card__open" onClick={() => onAction("view", item)}>
        <span className="ob-card__meta">
          <span className="ob-sr-only">Ver</span>
          <span className="ob-code">{order.code}</span>
          <span className="pw-card__client">{label || order.client}</span>
          <OrderMarks view={order} />
          {item.isNew && <NewOrderBadge at={item.arrivedAt} />}
        </span>
        <span className="pw-card__name" title={item.name}>{item.name}</span>
      </button>
      <OrderMenu items={getMenu(item, downloading)} name={item.name} onAction={(action) => onAction(action.key, item)} />
      <div className="pw-card__foot">
        <div className="pw-tags">
          <WorkTag tone={order.delivery.late ? "late" : item.isToday ? "today" : undefined}>
            <span className="ob-sr-only">Entrega </span><span className="pw-card__day">{order.delivery.label}</span>{order.delivery.late && <span className="ob-sr-only"> (atrasada)</span>}
          </WorkTag>
          {kind && <WorkTag icon={type?.code}>{kind}</WorkTag>}
          {isTypeMissing(item) && <WorkTag tone="today">Sin tipo</WorkTag>}
          {item.isChanged && <OrderReviewBadge />}
        </div>
        {!own && (
          <div className="pw-card__buttons">
            {item.step === STEP.TODO && !main.quiet && (
              <button type="button" className="ob-quick__button ob-quick__button--file" aria-label={`Descargar ${item.name}`} title="Descargar" aria-busy={downloading || undefined} disabled={downloading} onClick={() => onAction("download", item)}>
                <BoardIcon name="download" size={17} />
              </button>
            )}
            <button type="button" className={`ob-primary${main.quiet ? " is-quiet" : ""}`} disabled={busy || item.isBlocked} onClick={() => onAction(main.key, item)}>
              {busy ? "Guardando…" : main.label}
            </button>
          </div>
        )}
      </div>
      {alert && <p className="pw-card__alert" data-kind={alert.kind} title={alert.text}>{alert.text}</p>}
      {own && <div className="pw-card__own">{own}</div>}
    </article>
  );
}
