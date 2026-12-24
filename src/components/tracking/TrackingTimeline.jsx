import { StageIcon } from "./TrackingIcons";

const STATE_TEXT = { done: "Completada", current: "Etapa actual", upcoming: "Pendiente" };

function PartsProgress({ done, total }) {
  return (
    <>
      <span className="ctrk-parts-bar" aria-hidden="true"><span style={{ width: `${(done / total) * 100}%` }} /></span>
      <span>{done} de {total} partes terminadas</span>
    </>
  );
}

export default function TrackingTimeline({ steps, partsProgress }) {
  return (
    <section className="ctrk-card ctrk-timeline" aria-labelledby="ctrk-timeline-title">
      <h2 id="ctrk-timeline-title">El camino de tu pedido</h2>
      <ol>
        {steps.map((step, index) => (
          <li key={step.key} className={`ctrk-step is-${step.state}`} style={{ "--ctrk-i": index }} aria-current={step.state === "current" ? "step" : undefined}>
            <span className="ctrk-step__dot"><StageIcon step={step} /></span>
            <div className="ctrk-step__body">
              <div className="ctrk-step__head">
                <h3>{step.label}</h3>
                <span className="ctrk-sr-only">{STATE_TEXT[step.state]}</span>
                {step.state === "current" && <span className="ctrk-now" aria-hidden="true">Ahora</span>}
                {step.date && step.state !== "current" && <time>{step.date}</time>}
              </div>
              <p>{step.description}</p>
              {step.state === "current" && (step.date || partsProgress) && (
                <div className="ctrk-step__meta">
                  {partsProgress && <PartsProgress {...partsProgress} />}
                  {step.date && <time>Desde el {step.date}</time>}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
