import { useEffect, useState } from "react";
import { formatTimeAgo } from "../../utils/clientTracking";
import { Icons } from "../../utils/icons";

const CLOCK_MS = 30_000;

function UpdatedAgo({ updatedAt }) {
  const [now, setNow] = useState(updatedAt);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  return <>{formatTimeAgo(updatedAt, Math.max(now, updatedAt))}</>;
}

export default function TrackingSummary({ model, updatedAt, refreshing, refreshFailed, canRefresh, onRefresh }) {
  const total = model.steps.length;
  return (
    <section className="ctrk-summary" aria-labelledby="ctrk-headline">
      <div className="ctrk-summary__top">
        <span className="ctrk-order-id">Orden {model.shortId}</span>
        <div className="ctrk-updated">
          <span className={refreshFailed ? "ctrk-live is-stale" : "ctrk-live"} aria-hidden="true" />
          <UpdatedAgo updatedAt={updatedAt} />
          <button type="button" className="ctrk-refresh" onClick={onRefresh} disabled={!canRefresh} aria-label="Actualizar" title="Actualizar">
            <Icons.Refresh width={18} height={18} className={refreshing ? "ctrk-spin" : undefined} aria-hidden="true" />
          </button>
        </div>
      </div>

      <h1 id="ctrk-headline" aria-live="polite">{model.headline}</h1>
      {model.cancellationReason && <p className="ctrk-summary__reason">Motivo: {model.cancellationReason}</p>}

      {total > 0 && (
        <div className="ctrk-progress">
          <div className="ctrk-progress__bar" aria-hidden="true">
            {model.steps.map((step, index) => <span key={step.key} className={`is-${step.state}`} style={{ "--ctrk-i": index }} />)}
          </div>
          <span>Etapa {model.currentStep} de {total}</span>
        </div>
      )}

      {!model.isCancelled && (
        <dl className="ctrk-facts">
          <div>
            <dt>{model.delivery.label}</dt>
            <dd>{model.delivery.value}</dd>
          </div>
          <div>
            <dt>Pago</dt>
            <dd className={`ctrk-payment is-${model.payment.tone}`}>{model.payment.label}</dd>
          </div>
        </dl>
      )}
      {model.payment.notice && <p className="ctrk-summary__notice">{model.payment.notice}</p>}

      {/* Only the failure is announced; the clock would interrupt every minute. */}
      <p className="ctrk-summary__status" role="status">
        {refreshFailed && "No pudimos actualizar. Te mostramos la última información."}
      </p>
    </section>
  );
}
