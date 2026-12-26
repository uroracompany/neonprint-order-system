// Analítica: how the business has gone and where it is going, by week, month, quarter or year. It reads its own numbers.
// - onGo({ tab, filter }): leads to another part of Administración. onMessage(text): what a save says when it ends.
import { useEffect, useRef, useState } from "react";
import { useBusinessAnalytics } from "../../hooks/useBusinessAnalytics";
import { PERIODS, getRange, toShopDay } from "../../utils/businessPeriods";
import { getNow } from "../../utils/serverTime";
import MonthPicker from "../admin/MonthPicker";
import Segments from "../workbench/Segments";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import AnalyticsClients from "./AnalyticsClients";
import AnalyticsFuture from "./AnalyticsFuture";
import AnalyticsMoney from "./AnalyticsMoney";
import AnalyticsOverview from "./AnalyticsOverview";
import AnalyticsWork from "./AnalyticsWork";
import CostsWindow from "./CostsWindow";
import "../workbench/orderpage/OrderPage.css";
import "../admin/Admin.css";
import "../admin/AdminHome.css";
import "./Analytics.css";

const PARTS = [
  { value: "all", label: "Resumen" },
  { value: "money", label: "Dinero" },
  { value: "work", label: "Operación" },
  { value: "clients", label: "Clientes" },
  { value: "future", label: "Proyección" },
];

function AnalyticsLoading() {
  return (
    <div className="an-loading" role="status" aria-label="Cargando los números de Analítica">
      <i className="ob-skeleton ah-blank" />
      <div className="ah-pair"><i className="ob-skeleton ah-blank" /><i className="ob-skeleton ah-blank" /></div>
    </div>
  );
}

export default function Analytics({ onGo, onMessage }) {
  const [part, setPart] = useState("all");
  const [{ kind, step }, setPeriod] = useState({ kind: "month", step: 0 });
  const [isWriting, setIsWriting] = useState(false);
  const { view, costs, failed, isReading, refresh } = useBusinessAnalytics(kind, step);
  const barRef = useRef(null);
  // On a phone the parts do not all fit: the open one is always in sight.
  useEffect(() => { barRef.current?.querySelector("[aria-pressed=true]")?.scrollIntoView?.({ block: "nearest", inline: "center" }); }, [part]);

  const go = (next) => {
    setPart(next);
    barRef.current?.scrollIntoView?.({ block: "nearest" });
  };
  const openCosts = () => setIsWriting(true);
  const handleCostsSaved = async () => {
    await refresh();
    setIsWriting(false);
    onMessage("Gastos guardados");
  };

  let content = <AnalyticsLoading />;
  if (failed) content = <BoardMessage icon="offline" tone="returned" title="No pudimos cargar los números" text="Revisa tu conexión a internet y vuelve a intentarlo." actions={[{ label: "Reintentar", onClick: refresh }]} />;
  else if (view && part === "all") content = <AnalyticsOverview view={view} onPart={go} />;
  else if (view && part === "money") content = <AnalyticsMoney view={view} onCosts={openCosts} onInvoices={() => onGo({ tab: "invoices" })} />;
  else if (view && part === "work") content = <AnalyticsWork view={view} />;
  else if (view && part === "clients") content = <AnalyticsClients view={view} onLeaving={() => onGo({ tab: "clients", filter: "gone" })} />;
  else if (view) content = <AnalyticsFuture view={view} costs={costs} onCosts={openCosts} />;

  return (
    <div className="ob-root ah an" aria-busy={isReading}>
      <div ref={barRef} className="an-bar">
        <Segments label="Qué ver" options={PARTS} value={part} onChange={setPart} />
        {part !== "future" && (
          <div className="an-bar__time">
            <Segments label="Periodo" options={PERIODS} value={kind} onChange={(value) => setPeriod({ kind: value, step: 0 })} />
            <MonthPicker
              label="Periodo"
              title={getRange(kind, step, toShopDay(getNow())).title}
              canGoBack={Boolean(view?.range.canGoBack)}
              canGoOn={step < 0}
              onMove={(count) => setPeriod((current) => ({ ...current, step: current.step + count }))}
            />
          </div>
        )}
      </div>
      {content}
      {isWriting && <CostsWindow costs={costs} onSaved={handleCostsSaved} onClose={() => setIsWriting(false)} />}
    </div>
  );
}
