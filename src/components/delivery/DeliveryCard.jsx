// One order of Entrega: what is handed over, to whom and the one button it needs. `view`: presentDeliveryOrder. The one that
// somebody else handed over is dark until Entrega says Enterado. `thumbnails`: useProductionThumbnails.
import { DELIVERY_STEP } from "../../utils/deliveryOrderView";
import { getFirstName } from "../../utils/orderPresentation";
import WorkArt from "../production/WorkArt";
import { WorkTag } from "../production/WorkTags";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { PrimaryAction } from "../workbench/orderboard/OrderActions";
import OrderMarks from "../workbench/orderboard/OrderMarks";
import { PaymentPill } from "../workbench/orderboard/OrderStatusParts";
import "../workbench/orderboard/OrderBoard.css";
import "../production/WorkCard.css";
import "./Delivery.css";

const { READY, FIX, OTHER, DONE } = DELIVERY_STEP;
const startSentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);
function DeliveryTags({ view }) {
  const { step, delivery, handover, order } = view;
  if (step === DONE) {
    return (
      <div className="pw-tags">
        {handover && <WorkTag icon="user">La entregó {getFirstName(handover.name)}</WorkTag>}
        <WorkTag>{handover?.moment ? startSentence(handover.moment) : view.notice}</WorkTag>
      </div>
    );
  }
  return (
    <div className="pw-tags">
      <WorkTag tone={delivery.late ? "late" : view.isToday ? "today" : undefined}>
        Entrega {delivery.label}{delivery.late && <span className="ob-sr-only"> (atrasada)</span>}
      </WorkTag>
      {step === FIX ? <WorkTag>{view.repeated ? `Se repite: ${view.repeated}` : "La está corrigiendo Producción"}</WorkTag> : <PaymentPill tone={view.payment.tone}>{view.debt ? view.notice : view.payment.longLabel}</PaymentPill>}
      {order.operational_status === "blocked" && <WorkTag tone="late">Bloqueada</WorkTag>}
    </div>
  );
}

export default function DeliveryCard({ view, thumbnails, badge = null, busy = false, onAction }) {
  const { order, step, files, handover } = view;
  const notify = view.quick.find((action) => action.key === "notify");
  const isHanded = step === OTHER;
  return (
    <article className={`ob-card dl-card${isHanded ? " is-handed" : ""}`} data-stage={view.stage} data-item-id={view.id}>
      <div className="dl-card__top">
        <span className="pw-art">
          {files.length > 0 && <WorkArt file={files[0].file} thumbnails={thumbnails} />}
          {isHanded && <i><BoardIcon name="check" size={34} strokeWidth={3} /></i>}
          {!isHanded && files.length > 1 && <b aria-hidden="true">{files.length}</b>}
        </span>
        <div className="dl-card__copy">
          <button type="button" className="ob-card__open" onClick={() => onAction({ key: "view" }, order)}>
            <span className="ob-card__meta">
              <span className="ob-sr-only">Ver</span>{" "}
              <span className="ob-code">{view.code}</span>
              {step === READY && <OrderMarks view={view} />}
              {badge}
            </span>
            <span className="pw-card__name" title={view.client}>{view.client}</span>
          </button>
          <span className="pw-card__client" title={view.works}>{view.works}</span>
        </div>
      </div>
      {isHanded ? (
        <div className="dl-card__who">
          <b>{view.notice}</b>
          <span>{[startSentence(handover.moment), handover.receiver && `La recibió: ${handover.receiver}`].filter(Boolean).join(" · ")}</span>
        </div>
      ) : <DeliveryTags view={view} />}
      <div className="dl-card__buttons">
        {notify && <a className="ob-quick__button ob-quick__button--whatsapp" href={notify.href} target="_blank" rel="noopener noreferrer" aria-label={`${notify.description}, orden ${view.code}`}><BoardIcon name="whatsapp" />{notify.label}</a>}
        <PrimaryAction action={view.primary} order={order} onAction={onAction} busy={busy} />
      </div>
    </article>
  );
}
