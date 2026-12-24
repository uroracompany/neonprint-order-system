// Same frame as the loaded order, so nothing jumps when the data arrives.
const STAGES = [0, 1, 2, 3, 4, 5, 6];

function Bone({ width, height, shape = "" }) {
  return <span className={`ctrk-bone ${shape}`} style={{ "--ctrk-w": width, "--ctrk-h": height }} />;
}

// The skeleton is drawn twice while loading: first by App, then by the page. Both
// follow the document's clock, so the light does not restart at the handover.
function followPageClock(element) {
  element?.getAnimations?.({ subtree: true }).forEach((animation) => { animation.startTime = 0; });
}

export default function TrackingSkeleton({ leaving = false }) {
  return (
    <div ref={followPageClock} className={leaving ? "ctrk-skeleton is-leaving" : "ctrk-skeleton"} role="status" aria-hidden={leaving || undefined}>
      <section className="ctrk-summary">
        <div className="ctrk-summary__top" aria-hidden="true">
          <Bone width="150px" height="34px" shape="is-pill" />
          <div className="ctrk-updated">
            <Bone width="126px" />
            <Bone shape="is-round" />
          </div>
        </div>
        <h1>Cargando tu pedido…</h1>
        <div className="ctrk-progress" aria-hidden="true">
          <div className="ctrk-progress__bar">
            {STAGES.map((stage) => <span key={stage} style={{ "--ctrk-i": stage }} />)}
          </div>
          <Bone width="90px" height="22px" />
        </div>
        <div className="ctrk-facts" aria-hidden="true">
          {["190px", "150px"].map((width) => (
            <div key={width} className="ctrk-bones">
              <Bone width="110px" height="12px" />
              <Bone width={width} height="29px" />
            </div>
          ))}
        </div>
      </section>

      <div className="ctrk-columns" aria-hidden="true">
        <div className="ctrk-card">
          <Bone width="210px" height="22px" />
          <div className="ctrk-bones is-loose">
            {STAGES.map((stage) => (
              <div key={stage} className="ctrk-bone-row">
                <Bone shape="is-round" />
                <div className="ctrk-bones">
                  <Bone width="130px" height="16px" />
                  <Bone width="240px" height="12px" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="ctrk-side">
          <div className="ctrk-card">
            <Bone width="110px" height="22px" />
            <div className="ctrk-bones is-loose">
              {[0, 1, 2].map((row) => <Bone key={row} height="16px" />)}
            </div>
          </div>
          <div className="ctrk-card">
            <Bone width="180px" height="22px" />
            <div className="ctrk-bones is-loose">
              <Bone height="52px" shape="is-pill" />
              <Bone height="52px" shape="is-pill" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
