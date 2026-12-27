// What Administración changed in an order, for whoever has it: who, when and each thing before and after. It stays until the
// person says Enterado.
// - pendingReview: { reviews }, the ones of the order in useOrderEventReviews, from the oldest.
import { joinChanges, listReasons } from "../../utils/orderReviews";
import { formatMoment } from "../../utils/orderStage";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./ChangeNotice.css";

export default function OrderReviewCard({ pendingReview, onAcknowledge, acknowledging = false, error = "" }) {
  if (!pendingReview) return null;
  const { reviews } = pendingReview;
  const changes = joinChanges(reviews);
  const reasons = listReasons(reviews);
  const last = reviews[reviews.length - 1];
  return (
    <section className="op-card cn" aria-label="Cambios de Administración">
      <i className="cn__icon"><BoardIcon name="pencil" size={19} /></i>
      <div className="cn__text">
        <h3>{changes.length > 1 ? `Administración hizo ${changes.length} cambios` : "Administración cambió esta orden"}</h3>
        <small>{last.actor_name}, {formatMoment(last.created_at)}</small>
      </div>
      <button type="button" className="op-button" disabled={acknowledging} onClick={onAcknowledge}><BoardIcon name="check" size={16} strokeWidth={3} />Enterado</button>
      {(changes.length > 0 || reasons.length > 0) && (
        <dl>
          {changes.map((change) => (
            <div key={change.key}>
              <dt>{change.label}</dt>
              <dd>{change.before && <><s>{change.before}</s><BoardIcon name="send" size={15} /></>}<b>{change.after}</b></dd>
            </div>
          ))}
          {reasons.length > 0 && <div><dt>Motivo</dt><dd>{reasons.join(". ")}</dd></div>}
        </dl>
      )}
      {error && <p className="cn__error" role="alert">{error}</p>}
    </section>
  );
}
