// "Proyección": how the month and the year close, what would be sold next and when the shop fills up. view: presentAnalytics.
// costs, onCosts: WhatIf.
import { NEEDS } from "../../utils/businessAnalyticsView";
import { getMonthLabel, getMonthName, getMonthTitle, roundThousands } from "../../utils/businessSummaryView";
import BusinessFigures from "../admin/BusinessFigures";
import Panel from "../admin/Panel";
import ChartKey from "../charts/ChartKey";
import HorizontalBars from "../charts/HorizontalBars";
import LineChart from "../charts/LineChart";
import NotYet from "./NotYet";
import WhatIf from "./WhatIf";

const plain = (text) => ({ change: null, text });
const SOON = plain("Con 10 facturas en 3 días o más");
const LATER = plain("Con 6 meses de facturas");
// The next month sells so much less that it could look like a fall.
const SEASON_DROP = 0.92;

function getFigures({ soFar, closing, yearClosing, yearNote, quarter, year }) {
  return [
    { key: "month", icon: "clock", label: "Este mes cierra en", value: closing ? roundThousands(closing) : "Muy pronto", note: closing ? plain(`Llevas ${roundThousands(soFar)}`) : SOON },
    { key: "year", icon: "goal", label: "Este año cierra en", value: yearClosing ? roundThousands(yearClosing) : "Muy pronto", note: yearClosing ? yearNote : SOON },
    { key: "quarter", icon: "up", label: "Próximos 3 meses", value: quarter ? roundThousands(quarter.value) : "Aún no", note: quarter ? plain(`Entre ${roundThousands(quarter.low)} y ${roundThousands(quarter.high).replace("RD$ ", "")}`) : LATER },
    { key: "next", icon: "up", label: "Próximos 12 meses", value: year ? roundThousands(year) : "Aún no", note: year ? plain("Si sigue la tendencia") : LATER },
  ];
}

function SalesAhead({ months, ahead }) {
  const all = [...months, ...ahead];
  const now = months.length - 1;
  const { value: closing } = months[now];
  // From what this month closes in, so that both lines and the band start together.
  const from = (read) => all.map((item, index) => (index < now ? null : index === now ? closing : read(item)));
  return (
    <>
      <LineChart
        label="Facturado por mes y lo que viene"
        labels={all.map(({ month }, index) => (index === now ? "Este mes, al cierre" : getMonthTitle(month)))}
        ticks={all.flatMap(({ month }, at) => (at % 2 === (all.length - 1) % 2 ? [{ at, label: getMonthLabel(month) }] : []))}
        format={roundThousands}
        band={{ low: from((item) => item.low), high: from((item) => item.high) }}
        series={[
          { name: "Facturado", tone: "blue", values: all.map((item, index) => (index > now ? null : item.value)) },
          { name: "Proyección", tone: "blue", isDashed: true, values: from((item) => item.value).map((value, index) => (index === now ? closing : value)) },
        ]}
      />
      <p className="ah-say">
        {ahead[0].value < closing * SEASON_DROP && `${getMonthTitle(ahead[0].month).split(" ")[0]} suele bajar después de ${getMonthName(months[now].month)}: es la temporada, no una caída. `}
        La franja es donde debería caer 8 de cada 10 veces.
      </p>
    </>
  );
}

export default function AnalyticsFuture({ view, costs, onCosts }) {
  const { projection, known, moneyKnown } = view;
  const { hasForecast, base, rooms } = projection;
  return (
    <>
      <div className="an-figures"><BusinessFigures figures={getFigures(projection)} /></div>
      <Panel title="Hacia dónde va la venta" hint="Facturado por mes y lo que viene si sigue la tendencia" aside={hasForecast && <ChartKey items={[["Facturado", "blue"], ["Proyección", "dashed"], ["Entre estos dos", "band"]]} />}>
        {hasForecast ? <SalesAhead months={projection.months} ahead={projection.ahead} /> : <NotYet known={moneyKnown} needs={NEEDS.forecast} text="Con 6 meses de facturas se puede proyectar en serio." />}
      </Panel>
      <div className="an-half">
        <Panel title="¿Y si…?" hint="Mueve y mira qué pasaría en un mes">
          {base.average ? <WhatIf base={base} costs={costs} onCosts={onCosts} /> : <div className="an-ask"><p>Con 10 facturas y dos semanas de cobros podrás mover las órdenes y la venta promedio, y ver cuánto facturarías y ganarías.</p></div>}
        </Panel>
        <Panel title="Cuándo se llena el Taller" hint="Si el trabajo sigue creciendo igual">
          {known >= NEEDS.year && rooms.length > 0
            ? <HorizontalBars top={1} rows={rooms.map((room) => ({ key: room.key, name: room.name, value: room.use, text: room.when, note: `${room.weekly} de ${room.best} por semana` }))} />
            : <NotYet known={known} needs={NEEDS.year} text="Con 10 meses se sabe cuándo hará falta otra máquina o más gente." />}
        </Panel>
      </div>
    </>
  );
}
