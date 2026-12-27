// Where who leads an area shares its work (ADR 0010): what has no printer yet, and beside it what each printer has. `saving`: a Set
// of the files that wait (useFileSteps).
import { STEP, getPrinterQueues } from "../../utils/productionWork";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import PrintersPanel from "./PrintersPanel";
import SendTo from "./SendTo";
import { WorkEmpty } from "./WorkBoard";
import WorkCard from "./WorkCard";
import "./ShareBoard.css";

export default function ShareBoard({ work, printers, thumbnails, saving, loading = false, error = null, onRetry, onAction }) {
  if (error) return <div className="ob-root"><BoardMessage {...getBoardMessage({ error, onRetry })} /></div>;
  const waiting = work.filter((item) => item.step === STEP.SHARE);
  const queues = getPrinterQueues(work, printers);
  return (
    <div className="ob-root pw-share">
      <section aria-busy={loading || undefined}>
        <header className="pw-share__title">
          <h2>Por repartir{!loading && `: ${waiting.length}`}</h2>
          <p>Un toque en la impresora y el trabajo le llega.</p>
        </header>
        {!loading && !waiting.length && <WorkEmpty icon="check" title="Todo está repartido" hint="Cuando llegue un trabajo nuevo, entra aquí en verde" />}
        {waiting.length > 0 && (
          <div className="pw-list">
            {waiting.map((item) => (
              <WorkCard key={item.id} item={item} thumbnails={thumbnails} short onAction={onAction}>
                <SendTo item={item} queues={queues} busy={saving.has(item.id)} onAction={onAction} />
              </WorkCard>
            ))}
          </div>
        )}
      </section>
      <PrintersPanel queues={queues} saving={saving} onChange={(item) => onAction("unassign", item)} />
    </div>
  );
}
