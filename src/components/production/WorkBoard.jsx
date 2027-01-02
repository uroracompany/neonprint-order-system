// The board of an area: its files in three steps, and the ones finished today. The same for DTF, Digital and the room of
// Ploteo; `filter` is what each one adds before the search.
// - work: utils/productionWork.js, only what the filter lets through. movedId: the file that has just changed of step.
// - saving, downloading: Sets of the files that wait (useFileSteps).
// - drawShare(item): how the printer of one is chosen, for whoever does not share the work in another screen.
import { useState } from "react";
import { LANES, STEP, countStopped, getDoneWork, matchesWork } from "../../utils/productionWork";
import EmptyArt from "../workbench/EmptyArt";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import OrderFileCard from "../workbench/orderpage/OrderFileCard";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import WorkArt from "./WorkArt";
import WorkCard from "./WorkCard";
import { WorkTag } from "./WorkTags";
import "./WorkBoard.css";

export function WorkEmpty({ icon, title, hint }) {
  return (
    <div className="pw-empty">
      <EmptyArt icon={icon} />
      <p><b>{title}</b><small>{hint}</small></p>
    </div>
  );
}

const plural = (count) => `${count} ${count === 1 ? "archivo" : "archivos"}`;

function DoneList({ items, title, thumbnails, saving, onAction }) {
  return (
    <OrderPageCard title={title} aside={<small>{plural(items.length)}</small>}>
      {items.length ? (
        <ul className="op-files">
          {items.map((item) => (
            <OrderFileCard
              key={item.id}
              fileName={item.file.filename}
              name={item.name}
              picture={<WorkArt file={item.file} thumbnails={thumbnails} />}
              details={<><span>{item.order.code}</span><span>{item.order.client}</span>{item.by && <span>{item.by}</span>}</>}
              hasEye={false}
              onView={() => onAction("view", item)}
              aside={item.isOpen && (
                <button type="button" className="op-button" disabled={saving.has(item.id)} onClick={() => onAction("reopen", item)}>
                  <BoardIcon name="back" size={16} /><span>Volver a terminación</span>
                </button>
              )}
            />
          ))}
        </ul>
      ) : <WorkEmpty icon="check" title="Todavía no hay archivos listos" hint="Lo que marques listo hoy se queda aquí" />}
    </OrderPageCard>
  );
}

const Skeleton = () => (
  <div className="ob-card ob-card--skeleton pw-card" aria-hidden="true">{[0, 1, 2].map((line) => <span key={line} className="ob-skeleton" />)}</div>
);

export default function WorkBoard({ work, filter = null, showPrinter = false, thumbnails, movedId, saving, downloading, loading = false, error = null, onRetry, onAction, drawShare }) {
  const [search, setSearch] = useState("");
  const [showsDone, setShowsDone] = useState(false);
  // A phone shows one step at a time.
  const [lane, setLane] = useState(STEP.TODO);

  const found = work.filter((item) => matchesWork(item, search));
  const done = getDoneWork(found, search);
  const lanes = LANES.map((step) => {
    const items = found.filter((item) => item.step === step.key || (item.step === STEP.SHARE && step.key === STEP.TODO));
    return { ...step, items, stopped: items.filter((item) => item.stop).length };
  });
  const isEmpty = lanes.every((step) => !step.items.length);
  const isSearch = Boolean(search.trim());

  let content;
  if (error) content = <BoardMessage {...getBoardMessage({ error, onRetry })} />;
  // What was searched may be finished.
  else if (showsDone || (isSearch && isEmpty && done.length)) {
    content = <DoneList items={done} title={isSearch ? "Listos" : "Listos hoy"} thumbnails={thumbnails} saving={saving} onAction={onAction} />;
  } else if (isSearch && isEmpty) content = <BoardMessage {...getBoardMessage({ search: search.trim(), onClearSearch: () => setSearch("") })} />;
  else {
    content = (
      <>
        <div className="pw-tabs" role="group" aria-label="Paso">
          {lanes.map((step) => (
            <button key={step.key} type="button" aria-pressed={lane === step.key} onClick={() => setLane(step.key)}>
              <strong>{loading ? "" : step.items.length}</strong>{step.label}
            </button>
          ))}
        </div>
        <div className="pw-lanes" aria-busy={loading || undefined}>
          {lanes.map((step, index) => (
            <section key={step.key} className={`pw-lane${lane === step.key ? " is-shown" : ""}`} aria-label={step.label}>
              <header className="pw-lane__head">
                <i aria-hidden="true">{index + 1}</i>
                <h2>{step.label}</h2>
                {step.stopped > 0 && <WorkTag tone="today">{countStopped(step.stopped)}</WorkTag>}
                <strong>{loading ? "" : step.items.length}</strong>
              </header>
              {loading && <div className="pw-list"><Skeleton /></div>}
              {!loading && !step.items.length && <WorkEmpty {...step.empty} />}
              {step.items.length > 0 && (
                <div className="pw-list">
                  {step.items.map((item) => (
                    <WorkCard key={item.id} item={item} thumbnails={thumbnails} showPrinter={showPrinter} isMoved={movedId === item.id} busy={saving.has(item.id)} downloading={downloading.has(item.id)} onAction={onAction}>
                      {item.step === STEP.SHARE && drawShare?.(item)}
                    </WorkCard>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="ob-root">
      <div className="pw-bar">
        {filter}
        <label className="ob-search">
          <BoardIcon name="search" size={20} />
          <input type="search" aria-label="Buscar trabajos" placeholder="Buscar cliente, orden o archivo" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <button type="button" className="ob-pill" aria-pressed={showsDone} onClick={() => setShowsDone((shown) => !shown)}>
          <BoardIcon name="check" />Listos hoy {!loading && <span className="ob-pill__count">{getDoneWork(work, "").length}</span>}
        </button>
      </div>
      {content}
    </div>
  );
}
