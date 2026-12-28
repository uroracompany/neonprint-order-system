// What is seen and of when, over the numbers of a part of Administración.
// - label, parts, part, onPart: Segments. period: { kind, step } of getRange, null when the numbers are not of one. canGoBack: if there is one before.
import { useEffect, useRef } from "react";
import { PERIODS, getRange, toShopDay } from "../../utils/businessPeriods";
import { getNow } from "../../utils/serverTime";
import MonthPicker from "../admin/MonthPicker";
import Segments from "../workbench/Segments";
import "./Analytics.css";

export default function PeriodBar({ label, parts, part, onPart, period, canGoBack, onPeriod }) {
  const barRef = useRef(null);
  // On a phone the parts do not all fit, and one can be opened from further down: the open one is always in sight.
  useEffect(() => { barRef.current?.querySelector("[aria-pressed=true]")?.scrollIntoView?.({ block: "nearest", inline: "center" }); }, [part]);
  return (
    <div ref={barRef} className="an-bar">
      <Segments label={label} options={parts} value={part} onChange={onPart} />
      {period && (
        <div className="an-bar__time">
          <Segments label="Periodo" options={PERIODS} value={period.kind} onChange={(kind) => onPeriod({ kind, step: 0 })} />
          <MonthPicker
            label="Periodo"
            title={getRange(period.kind, period.step, toShopDay(getNow())).title}
            canGoBack={canGoBack}
            canGoOn={period.step < 0}
            onMove={(count) => onPeriod({ ...period, step: period.step + count })}
          />
        </div>
      )}
    </div>
  );
}
