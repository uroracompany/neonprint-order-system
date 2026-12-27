// "Dinero": what comes in, what is left after the costs and what is owed. view: presentAnalytics.
// onCosts(): opens the costs of the month. onInvoices(): leads to Facturas, where the money starts.
import { getPeriod, sayPeriod } from "../../utils/businessPeriods";
import { countOf, formatPercent, roundThousands } from "../../utils/businessSummaryView";
import { formatMoney, roundMoney } from "../../utils/money";
import BusinessFigures from "../admin/BusinessFigures";
import Panel from "../admin/Panel";
import ChartKey from "../charts/ChartKey";
import HorizontalBars from "../charts/HorizontalBars";
import StepBars from "../charts/StepBars";
import TimeColumns from "../charts/TimeColumns";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardMessage from "../workbench/orderboard/BoardMessage";

const UNITS = { day: { each: "cada día", one: "un día" }, week: { each: "cada semana", one: "una semana" }, month: { each: "cada mes", one: "un mes" } };
const inWhole = (value) => formatMoney(Math.round(value));

// With fewer days than these, one good day would seem to be all of them.
const DAYS_TO_AVERAGE = 3;
const describeOwed = ({ owed, daysToCollect }) => (owed <= 0 ? "Nadie te debe" : daysToCollect === null ? "Te deben" : `Tardas ${countOf(daysToCollect, "día")} en cobrar`);

// In a month that has not ended all its costs are already counted, so a percent would not be the one of Resumen, "a este ritmo".
function describeProfit({ profit, share }, isNow) {
  if (profit <= 0) return `Faltan ${formatMoney(-profit)} por cubrir`;
  return isNow ? "Ya cubriste todos los gastos" : `${formatPercent(share)} de lo facturado`;
}

function getFigures(money, isNow) {
  const { costs } = money;
  return [
    { key: "billed", icon: "receipt", label: "Facturado", value: formatMoney(money.billed), note: money.billedNote },
    { key: "collected", icon: "cash", label: "Cobrado", value: formatMoney(money.collected), note: money.collectedNote },
    { key: "average", icon: "goal", label: "Venta promedio", value: money.average ? inWhole(money.average) : "Sin ventas", note: money.averageNote },
    costs
      ? { key: "profit", icon: "up", label: "Ganancia estimada", value: costs.profit > 0 ? formatMoney(costs.profit) : "Aún no hay", note: { change: null, text: describeProfit(costs, isNow) } }
      : { key: "owed", icon: "clock", label: "Por cobrar", value: formatMoney(money.owed), note: { change: null, text: describeOwed(money) } },
  ];
}

function BreakEven({ money: { billed, costs }, isNow }) {
  if (costs.coveredOn) return <><b>Punto de equilibrio:</b> {roundThousands(costs.needed)}. Lo pasaste el {costs.coveredOn}; desde ahí cada venta deja ganancia.</>;
  return <><b>Punto de equilibrio:</b> {roundThousands(costs.needed)}. {isNow ? "Faltan" : "Faltaron"} {roundThousands(costs.needed - billed)} para cubrir los gastos.</>;
}

export default function AnalyticsMoney({ view, onCosts, onInvoices }) {
  const { money, unit, range, kind } = view;
  if (!view.hasMoney) return <BoardMessage icon="receipt" title="El dinero empieza con la primera factura" text="Cuando Diseño haga facturas verás aquí lo que vendes, lo que cobras, lo que te deben y lo que ganas." actions={[{ label: "Ir a Facturas", onClick: onInvoices }]} />;
  if (!money) return <BoardMessage icon="receipt" title="Todavía no había facturas" text="El dinero se cuenta desde la primera factura del sistema." />;

  const { costs } = money;
  const moved = roundMoney(money.owed - money.openingOwed);
  const costsButton = <button type="button" className="op-button" onClick={onCosts}><BoardIcon name={costs ? "edit" : "plus"} size={16} />{costs ? "Cambiar los gastos" : "Escribir los gastos"}</button>;
  return (
    <>
      <div className="an-figures"><BusinessFigures figures={getFigures(money, range.isNow)} /></div>
      <Panel title="El dinero que entra" hint={`Cobrado ${UNITS[unit].each}`} aside={<ChartKey items={[["Cobrado", "blue"], ...(costs ? [[`Lo que cuesta operar ${UNITS[unit].one}`, "limit"]] : [])]} />}>
        <TimeColumns label="Dinero cobrado" items={view.columns.map((column) => ({ ...column, parts: [{ name: "Cobrado", tone: "blue", value: column.collected }] }))} format={formatMoney} limit={money.limit} />
        <p className="ah-say">
          {money.workdays < DAYS_TO_AVERAGE ? `Con ${DAYS_TO_AVERAGE} días de cobros verás cuánto entra cada día.` : <>Entran <b>{roundThousands(money.collected / money.workdays)}</b> por día de trabajo.</>}{" "}
          {costs ? <>Para cubrir materiales y gastos hacen falta <b>{roundThousands(costs.neededDaily)}</b>.</> : "Escribe tus gastos y verás cuánto hace falta para cubrir el día."}
        </p>
      </Panel>
      <div className="an-half">
        <Panel title="De la venta a la ganancia" hint={costs ? "Estimada con los gastos que escribiste" : "El sistema todavía no conoce tus gastos"} aside={costs && costsButton}>
          {costs ? (
            <>
              <StepBars
                format={formatMoney}
                rows={[
                  { key: "billed", name: "Facturado", value: money.billed, kind: "start" },
                  { key: "materials", name: "Materiales", value: costs.materials, kind: "less" },
                  { key: "fixed", name: "Gastos fijos", note: costs.since ? `Desde el ${costs.since}` : kind === "week" ? "La parte de una semana" : range.isNow ? "Con el mes completo" : "", value: costs.fixed, kind: "less" },
                  { key: "profit", name: costs.profit < 0 ? "Falta por cubrir" : "Ganancia", value: costs.profit, kind: "end" },
                ]}
              />
              <p className="ah-say"><BreakEven money={money} isNow={range.isNow} /></p>
            </>
          ) : (
            <div className="an-ask"><p>Escribe la nómina, el local, la luz y cuánto se va en materiales. Con eso sabrás la ganancia y desde qué día del mes empiezas a ganar.</p>{costsButton}</div>
          )}
        </Panel>
        <Panel title="Lo que te deben" hint={`Cómo cambió ${sayPeriod(range)}`}>
          <StepBars
            format={formatMoney}
            rows={[
              { key: "before", name: `Al empezar ${getPeriod(kind).the}`, value: money.openingOwed, kind: "start" },
              { key: "billed", name: "Facturado", value: money.billed, kind: "more" },
              { key: "collected", name: "Cobrado", value: money.collected, kind: "less" },
              { key: "owed", name: "Te deben", value: money.owed, kind: "end" },
            ]}
          />
          <p className="ah-say">
            {moved === 0 ? "Cobraste lo mismo que vendiste." : <>{moved > 0 ? "Vendiste más de lo que cobraste: " : "Cobraste lo que vendiste y parte de lo anterior: "}<b>{formatMoney(Math.abs(moved))}</b> {moved > 0 ? "más" : "menos"} en la calle.</>}
            {money.daysToCollect !== null && <> En promedio tardas <b>{countOf(money.daysToCollect, "día")}</b> en cobrar.</>}
          </p>
        </Panel>
      </div>
      {money.methods.length > 0 && <Panel title="Cómo te pagan" hint="De lo cobrado"><HorizontalBars key={range.from} rows={money.methods} /></Panel>}
    </>
  );
}
