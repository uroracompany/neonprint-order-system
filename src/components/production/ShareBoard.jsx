// Where who leads an area shares its work (ADR 0010): they touch the files that have no printer yet and then the printer they go
// to, beside them with what each one has. `saving`: a Set of the files that wait (useFileSteps).
import { useRef, useState } from "react";
import { STEP, getPrinterQueues } from "../../utils/productionWork";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import PickRow from "./PickRow";
import PrintersPanel from "./PrintersPanel";
import { WorkEmpty } from "./WorkBoard";
import "./ShareBoard.css";

export default function ShareBoard({ work, printers, thumbnails, saving, loading = false, error = null, onRetry, onAction }) {
  const [chosen, setChosen] = useState(() => new Set());
  const panelRef = useRef(null);
  if (error) return <div className="ob-root"><BoardMessage {...getBoardMessage({ error, onRetry })} /></div>;
  const waiting = work.filter((item) => item.step === STEP.SHARE);
  const free = waiting.filter((item) => !item.isBlocked && !saving.has(item.id));
  // One alone needs no choosing.
  const picked = waiting.length === 1 ? free : free.filter((item) => chosen.has(item.id));
  const isAll = picked.length === free.length;
  const toggle = (id) => setChosen((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const send = (printer) => {
    setChosen(new Set());
    onAction("assign", picked, printer);
  };
  return (
    <div className="ob-root pw-share">
      <section aria-busy={loading || undefined}>
        <header className="pw-share__title">
          <h2>Por repartir{!loading && `: ${waiting.length}`}</h2>
          {waiting.length === 1 && <p>Elige la impresora y el trabajo le llega.</p>}
          {waiting.length > 1 && <p>Toca los archivos y luego su impresora.</p>}
          {free.length > 1 && (
            <button type="button" className="op-button" onClick={() => setChosen(new Set(isAll ? [] : free.map((item) => item.id)))}>{isAll ? "Quitar selección" : "Elegir todos"}</button>
          )}
        </header>
        {!loading && !waiting.length && <WorkEmpty icon="check" title="Todo está repartido" hint="Cuando llegue un trabajo nuevo, entra aquí en verde" />}
        {waiting.length > 0 && (
          <ul className="pw-picks">
            {waiting.map((item) => (
              <PickRow key={item.id} item={item} thumbnails={thumbnails} isPicked={picked.includes(item)} busy={saving.has(item.id)} onPick={() => toggle(item.id)} onAction={onAction} />
            ))}
          </ul>
        )}
        {picked.length > 0 && (
          <button type="button" className="ob-primary pw-share__go" onClick={() => panelRef.current.scrollIntoView({ behavior: "smooth" })}>Elegir impresora</button>
        )}
      </section>
      <PrintersPanel ref={panelRef} queues={getPrinterQueues(work, printers)} picked={picked} saving={saving} onSend={send} onChange={(item) => onAction("unassign", item)} />
    </div>
  );
}
