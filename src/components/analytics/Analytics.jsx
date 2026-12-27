// Analítica: how the business has gone and where it is going, by week, month, quarter or year. It reads its own numbers.
// - onGo({ tab, filter }): leads to another part of Administración. onMessage(text): what a save says when it ends.
import { useState } from "react";
import { useBusinessAnalytics } from "../../hooks/useBusinessAnalytics";
import AnalyticsClients from "./AnalyticsClients";
import AnalyticsFuture from "./AnalyticsFuture";
import AnalyticsMoney from "./AnalyticsMoney";
import AnalyticsOverview from "./AnalyticsOverview";
import AnalyticsWork from "./AnalyticsWork";
import CostsWindow from "./CostsWindow";
import NumbersWait from "./NumbersWait";
import PeriodBar from "./PeriodBar";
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

export default function Analytics({ onGo, onMessage }) {
  const [part, setPart] = useState("all");
  const [period, setPeriod] = useState({ kind: "month", step: 0 });
  const [isWriting, setIsWriting] = useState(false);
  const { view, costs, failed, isReading, refresh } = useBusinessAnalytics(period.kind, period.step);

  const openCosts = () => setIsWriting(true);
  const handleCostsSaved = async () => {
    await refresh();
    setIsWriting(false);
    onMessage("Gastos guardados");
  };

  let content;
  if (failed || !view) content = <NumbersWait failed={failed} onRetry={refresh} />;
  else if (part === "all") content = <AnalyticsOverview view={view} onPart={setPart} />;
  else if (part === "money") content = <AnalyticsMoney view={view} onCosts={openCosts} onInvoices={() => onGo({ tab: "invoices" })} />;
  else if (part === "work") content = <AnalyticsWork view={view} />;
  else if (part === "clients") content = <AnalyticsClients view={view} onLeaving={() => onGo({ tab: "clients", filter: "gone" })} />;
  else content = <AnalyticsFuture view={view} costs={costs} onCosts={openCosts} />;

  return (
    <div className="ob-root ah an" aria-busy={isReading}>
      <PeriodBar label="Qué ver" parts={PARTS} part={part} onPart={setPart} period={part === "future" ? null : period} canGoBack={Boolean(view?.range.canGoBack)} onPeriod={setPeriod} />
      {content}
      {isWriting && <CostsWindow costs={costs} onSaved={handleCostsSaved} onClose={() => setIsWriting(false)} />}
    </div>
  );
}
