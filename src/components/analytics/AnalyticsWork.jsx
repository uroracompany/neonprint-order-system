// "Operación": how long the work takes, where it stops, and when it comes in. view: presentAnalytics.
import { NEEDS, ORDERS_NEEDED } from "../../utils/businessAnalyticsView";
import { formatTime } from "../../utils/businessPeriods";
import { countOf } from "../../utils/businessSummaryView";
import BusinessFigures from "../admin/BusinessFigures";
import Panel from "../admin/Panel";
import ChartKey from "../charts/ChartKey";
import HeatGrid from "../charts/HeatGrid";
import LineChart from "../charts/LineChart";
import NotYet from "./NotYet";
import StageTimes from "./StageTimes";

const ORDERS = { one: "orden", many: "órdenes", saved: "órdenes guardadas" };
const MARKS = [0, 5, 10, 15];
const plain = (text) => ({ change: null, text });

function getFigures({ lead, leadNote, onTimeText, onTimeNote, open, late, returned }) {
  return [
    // Less time is better, so it has no arrow.
    { key: "lead", icon: "clock", label: "Tarda una orden", value: formatTime(lead), note: plain(leadNote.text) },
    { key: "onTime", icon: "check", label: "Entregadas a tiempo", value: onTimeText, note: onTimeNote },
    { key: "open", icon: "orders", label: "En curso", value: open.toLocaleString("en-US"), note: plain(late ? countOf(late, "atrasada") : "Ninguna atrasada") },
    { key: "returned", icon: "back", label: "Se repiten", value: returned, note: plain("Volvieron a Producción") },
  ];
}

function WorkFlow({ stuck, longest }) {
  if (stuck) return <><b>{stuck.name}</b> tarda {formatTime(stuck.time)} y lo normal son {formatTime(stuck.usual)}. Si lo recupera, cada orden sale {formatTime(stuck.extra)} antes.</>;
  if (!longest?.time) return "Cuando las órdenes avancen verás cuánto tarda cada etapa.";
  return <>La etapa más larga es <b>{longest.name}</b>, con {formatTime(longest.time)}. {longest.usual ? "Es lo normal en ella." : "Con 4 meses sabrás si es lo normal."}</>;
}

export default function AnalyticsWork({ view }) {
  const { work, known, recorded } = view;
  const { stages, stuck, longest, leadWeeks, busy } = work;
  const hasWeeks = known >= NEEDS.leadWeeks && leadWeeks.length > 1 && recorded >= ORDERS_NEEDED;
  return (
    <>
      <div className="an-figures"><BusinessFigures figures={getFigures(work)} /></div>
      <div className="ah-pair">
        <Panel title="Dónde se detiene el trabajo" hint="Tiempo de una orden en cada etapa, con noches y domingos" aside={stages.some(({ usual }) => usual) && <ChartKey items={[["Lo normal", "limit"]]} />}>
          <StageTimes stages={stages} stuck={stuck} />
          <p className="ah-say"><WorkFlow stuck={stuck} longest={longest} /></p>
        </Panel>
        <Panel title="Lo que tarda una orden" hint="Desde que se crea hasta que se entrega" aside={hasWeeks && <ChartKey items={[["La mitad sale antes de", "blue"], ["9 de cada 10", "orange"]]} />}>
          {hasWeeks ? (
            <LineChart
              label="Días que tarda una orden, semana por semana"
              labels={leadWeeks.map((week) => `Semana del ${week.label}`)}
              ticks={MARKS.filter((at) => at < leadWeeks.length).map((at) => ({ at, label: leadWeeks[at].label }))}
              format={formatTime}
              formatScale={(value) => `${value} d`}
              series={[{ name: "La mitad, antes de", tone: "blue", values: leadWeeks.map((week) => week.half) }, { name: "9 de cada 10, antes de", tone: "orange", values: leadWeeks.map((week) => week.most) }]}
            />
          ) : known < NEEDS.leadWeeks
            ? <NotYet known={known} needs={NEEDS.leadWeeks} text="Con 6 semanas verás si vas más rápido o más lento." />
            : <NotYet known={recorded} needs={ORDERS_NEEDED} unit={ORDERS} text="Con 30 órdenes verás si vas más rápido o más lento." />}
        </Panel>
      </div>
      <Panel title="Cuándo entra el trabajo" hint="Órdenes nuevas por día y hora, en 4 meses">
        <HeatGrid caption="Más oscuro, más órdenes" columns={busy.hours} rows={busy.rows} describe={(day, hour, value) => `${day} a las ${hour}: ${countOf(value, "orden", "órdenes")}`} />
        {busy.peak && <p className="ah-say">La hora más fuerte es el <b>{busy.peak.day} a las {busy.peak.hour}</b></p>}
      </Panel>
    </>
  );
}
