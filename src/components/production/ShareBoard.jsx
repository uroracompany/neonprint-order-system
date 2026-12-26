// Where who leads an area shares its work (ADR 0010): what has no printer yet, and beside it what each printer has.
import { STEP, describeQueue, getPrinterOptions, getPrinterQueues } from "../../utils/productionWork";
import { getPrintTypes } from "../../utils/constants";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import Segments from "../workbench/Segments";
import PrintersPanel from "./PrintersPanel";
import { WorkEmpty } from "./WorkBoard";
import WorkCard from "./WorkCard";
import "./ShareBoard.css";

function SendTo({ item, queues, busy, onAction }) {
  const types = getPrintTypes(item.file.production_area_code).map((type) => ({ value: type.code, label: type.shortLabel, icon: type.code }));
  const options = getPrinterOptions(queues, item.type?.code);
  return (
    <>
      <Segments label={`Tipo de ${item.name}`} options={types} value={item.type?.code} disabled={busy} onChange={(type) => onAction("type", item, type)} />
      <div className="pw-send" role="group" aria-label={`Enviar ${item.name} a`}>
        <span>Enviar a</span>
        {options.length ? (
          <div>
            {options.map(({ printer, isBest, ...queue }) => (
              <button key={printer.id} type="button" className={isBest ? "is-best" : undefined} disabled={busy || item.isBlocked} onClick={() => onAction("assign", item, printer)}>
                {printer.name}<small>{describeQueue(queue)}</small>
              </button>
            ))}
          </div>
        ) : <p>No hay impresoras de este tipo. Administración las agrega.</p>}
      </div>
    </>
  );
}

export default function ShareBoard({ work, printers, thumbnails, busy, loading = false, error = null, onRetry, onAction }) {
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
                <SendTo item={item} queues={queues} busy={busy} onAction={onAction} />
              </WorkCard>
            ))}
          </div>
        )}
      </section>
      <PrintersPanel queues={queues} busy={busy} onChange={(item) => onAction("unassign", item)} />
    </div>
  );
}
