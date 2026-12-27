// "Operación": how long the work takes, where it stops, and how much the machines and the people do. view: presentAnalytics.
import { NEEDS, ORDERS_NEEDED } from "../../utils/businessAnalyticsView";
import { formatTime, sayPeriod } from "../../utils/businessPeriods";
import { countOf, formatPercent } from "../../utils/businessSummaryView";
import BusinessFigures from "../admin/BusinessFigures";
import ChangeNote from "../admin/ChangeNote";
import Panel from "../admin/Panel";
import ChartKey from "../charts/ChartKey";
import HeatGrid from "../charts/HeatGrid";
import HorizontalBars from "../charts/HorizontalBars";
import LineChart from "../charts/LineChart";
import { PersonAvatar } from "../workbench/PersonOption";
import NotYet from "./NotYet";
import StageTimes from "./StageTimes";

const ORDERS = { one: "orden", many: "órdenes", saved: "órdenes guardadas" };
const FILES = { one: "archivo", many: "archivos", saved: "archivos en 6 meses" };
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
  const { work, known, recorded, range } = view;
  const { stages, stuck, longest, leadWeeks, printers, busiest, busy, people } = work;
  const hasWeeks = known >= NEEDS.leadWeeks && leadWeeks.length > 1 && recorded >= ORDERS_NEEDED;
  return (
    <>
      <div className="an-figures"><BusinessFigures figures={getFigures(work)} /></div>
      <div className="ah-pair">
        <Panel title="Dónde se detiene el trabajo" hint="Tiempo de una orden en cada etapa" aside={stages.some(({ usual }) => usual) && <ChartKey items={[["Lo normal", "limit"]]} />}>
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
      <div className="an-half">
        <Panel title="Cuánto usas cada impresora" hint="Últimas 4 semanas contra sus mejores semanas">
          {known < NEEDS.printers
            ? <NotYet known={known} needs={NEEDS.printers} text="Con 8 semanas se sabe cuánto puede dar cada una." />
            : printers.length > 0
              ? <HorizontalBars top={1} rows={printers.map(({ key, name, use }) => ({ key, name, value: use, text: formatPercent(use) }))} />
              : <NotYet known={busiest} needs={ORDERS_NEEDED} unit={FILES} text="Con 30 archivos en una impresora se sabe cuánto puede dar." />}
        </Panel>
        <Panel title="Cuándo entra el trabajo" hint="Órdenes nuevas por día y hora, en 4 meses">
          <HeatGrid caption="Más oscuro, más órdenes" columns={busy.hours} rows={busy.rows} describe={(day, hour, value) => `${day} a las ${hour}: ${countOf(value, "orden", "órdenes")}`} />
          {busy.peak && <p className="ah-say">La hora más fuerte es el <b>{busy.peak.day} a las {busy.peak.hour}</b>.</p>}
        </Panel>
      </div>
      {people.length > 0 && (
        <Panel title="Productividad del equipo" hint={`Trabajos terminados ${sayPeriod(range)}`}>
          <table className="an-table an-people">
            <thead><tr><th scope="col">Persona</th><th scope="col">Trabajos</th><th scope="col">Contra antes</th><th scope="col">Tarda en cada uno</th></tr></thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.key}>
                  <th scope="row"><div><PersonAvatar name={person.name} /><span>{person.name}<small>{person.area}</small></span></div></th>
                  <td><b>{person.done}</b></td>
                  <td><ChangeNote note={person.move || plain("Sin comparación")} /></td>
                  <td>{formatTime(person.time)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  );
}
