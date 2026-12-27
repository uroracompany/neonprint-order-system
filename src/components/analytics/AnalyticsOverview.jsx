// "Resumen": how the company is, how much it grows and what moves it the most. view: presentAnalytics. onPart(part): leads to another one.
import { getPeriod } from "../../utils/businessPeriods";
import { countOf, formatThousands } from "../../utils/businessSummaryView";
import { formatMoney } from "../../utils/money";
import Panel from "../admin/Panel";
import ChartKey from "../charts/ChartKey";
import LineChart from "../charts/LineChart";
import TimeColumns from "../charts/TimeColumns";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import GrowthTable from "./GrowthTable";
import HealthPanel from "./HealthPanel";

const asNumber = (value) => value.toLocaleString("en-US");
// Half an order is not a line of the scale.
const asScale = (value) => (Number.isInteger(value) ? asNumber(value) : "");

export default function AnalyticsOverview({ view, onPart }) {
  const { range, pace, hasMoney } = view;
  const { now, last } = getPeriod(view.kind);
  const name = range.isNow ? now : range.title;
  const lines = [...(pace.before ? [{ name: last, tone: "grey", values: pace.before }] : []), { name, tone: "blue", values: pace.now }];
  return (
    <>
      <HealthPanel health={view.health} period={range.title} onPart={onPart} />
      <div className="ah-pair">
        <Panel title="Cuánto creces" hint="Cada periodo contra el anterior, a la misma altura"><GrowthTable rows={view.growth} hasMoney={hasMoney} /></Panel>
        <Panel title="Lo que dicen los números" hint="Lo que más mueve el negocio ahora">
          {view.findings.length === 0 && <p className="ah-say">Todavía hay muy pocas órdenes y facturas para sacar conclusiones.</p>}
          <ul className="an-findings">
            {view.findings.map(({ key, icon, title, text, label, go }) => (
              <li key={key}>
                <i><BoardIcon name={icon} size={18} /></i>
                <div><h3>{title}</h3><p>{text}</p><button type="button" className="op-link" onClick={() => onPart(go)}>{label}</button></div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <div className="ah-pair">
        <Panel title={hasMoney ? "El ritmo de la venta" : "El ritmo de las órdenes"} hint={`${hasMoney ? "Lo facturado, sumado" : "Las órdenes nuevas, sumadas"} día por día`} aside={pace.before && <ChartKey items={[...lines].reverse().map((line) => [line.name, line.tone])} />}>
          <LineChart label={`${hasMoney ? "Facturado" : "Órdenes nuevas"} día por día`} labels={pace.labels} ticks={pace.ticks} format={hasMoney ? formatMoney : asNumber} formatScale={hasMoney ? formatThousands : asScale} series={lines} />
        </Panel>
        <Panel title="Órdenes que entran" hint={`${countOf(view.orders, "orden", "órdenes")} · ${view.ordersNote.text}`}>
          <TimeColumns label="Órdenes nuevas" items={view.columns.map((column) => ({ ...column, parts: [{ name: "Órdenes", tone: "blue", value: column.orders }] }))} format={asNumber} formatScale={asScale} />
        </Panel>
      </div>
    </>
  );
}
