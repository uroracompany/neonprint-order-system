// How long an order stays in each stage, with a mark on what it usually takes, and how many are there now.
// stages, stuck: from presentAnalytics().work; `stuck` is the one that is slower than always, or null.
import { formatTime } from "../../utils/businessPeriods";
import { countOf } from "../../utils/businessSummaryView";
import BoardIcon from "../workbench/orderboard/BoardIcon";

export default function StageTimes({ stages, stuck }) {
  const highest = Math.max(...stages.map(({ time, usual }) => Math.max(time || 0, usual || 0)), 0.1);
  return (
    <ul className="an-stages">
      {stages.map(({ key, name, stage, time, usual, waiting }) => {
        const isStuck = key === stuck?.key;
        return (
          <li key={key} data-stage={stage} className={isStuck ? "is-stuck" : undefined}>
            <p>{name}{isStuck && <em><BoardIcon name="alert" size={14} strokeWidth={2.8} />Cuello de botella</em>}</p>
            <span aria-hidden="true"><i style={{ width: `${((time || 0) / highest) * 100}%` }} />{usual && <u style={{ left: `${(usual / highest) * 100}%` }} />}</span>
            <b>{time === null ? "" : formatTime(time)}</b>
            <small>{countOf(waiting, "orden", "órdenes")} ahí</small>
          </li>
        );
      })}
    </ul>
  );
}
