// "Clientes": who comes, who comes back, who is being lost and on whom the business depends. view: presentAnalytics.
// onLeaving(): the list of the good clients that no longer come.
import { NEEDS } from "../../utils/businessAnalyticsView";
import { countOf, formatPercent, roundThousands } from "../../utils/businessSummaryView";
import BusinessFigures from "../admin/BusinessFigures";
import Panel from "../admin/Panel";
import ChartKey from "../charts/ChartKey";
import HorizontalBars from "../charts/HorizontalBars";
import TimeColumns from "../charts/TimeColumns";
import NotYet from "./NotYet";

const DAYS_BACK = [30, 60, 90];
// One client, or three, that are too much of the business.
const TOO_MUCH_OF_ONE = 0.2;
const TOO_MUCH_OF_THREE = 0.4;
const asNumber = (value) => value.toLocaleString("en-US");
const plain = (text) => ({ change: null, text });

function getFigures({ clients, known }) {
  const { total, fresh, back } = clients;
  const hasBack = known >= NEEDS.clients;
  const orders = `${Number(clients.orders.toFixed(1))} ${clients.orders === 1 ? "pedido" : "pedidos"}`;
  return [
    { key: "total", icon: "people", label: "Hicieron pedidos", value: asNumber(total), note: clients.totalNote },
    { key: "fresh", icon: "plus", label: "Clientes nuevos", value: asNumber(fresh), note: clients.freshNote },
    { key: "back", icon: "refresh", label: "Volvieron a pedir", value: hasBack ? formatPercent(back / (total || 1)) : "Aún no", note: plain(hasBack ? countOf(back, "cliente") : "Con 2 meses de datos") },
    clients.isByAmount
      ? { key: "value", icon: "cash", label: known >= NEEDS.year ? "Deja un cliente al año" : "Ha dejado cada cliente", value: roundThousands(clients.value), note: plain(`En ${orders}`) }
      : { key: "value", icon: "orders", label: known >= NEEDS.year ? "Pide un cliente al año" : "Ha pedido cada cliente", value: orders, note: plain("En promedio") },
  ];
}

export default function AnalyticsClients({ view, onLeaving }) {
  const { clients, known } = view;
  const { months, top, first3, first10, groups, cohorts, isByAmount, isMixed } = clients;
  const hasMonths = months.length > 2;
  const of = isByAmount ? "la venta" : "los pedidos";
  const dependsTooMuch = top[0]?.share > TOO_MUCH_OF_ONE || first3 > TOO_MUCH_OF_THREE;
  return (
    <>
      <div className="an-figures"><BusinessFigures figures={getFigures(view)} /></div>
      <div className="ah-pair">
        <Panel title="Nuevos y los que vuelven" hint="Clientes que pidieron cada mes" aside={hasMonths && <ChartKey items={[["Volvieron", "blue"], ["Nuevos", "green"]]} />}>
          {hasMonths ? (
            <TimeColumns
              label="Clientes por mes"
              items={months.map((month, index) => ({ ...month, isNow: index === months.length - 1, parts: [{ name: "Nuevos", tone: "green", value: month.fresh }, { name: "Volvieron", tone: "blue", value: month.back }] }))}
              format={asNumber}
              formatScale={(value) => (Number.isInteger(value) ? asNumber(value) : "")}
            />
          ) : <NotYet known={known} needs={NEEDS.clients} text="Con 2 meses se separa a los nuevos de los que vuelven." />}
        </Panel>
        <Panel title="De quién dependes" hint={`De ${of} ${known >= NEEDS.year ? "de los últimos 12 meses" : "hasta hoy"}`}>
          <HorizontalBars top={top[0]?.share} rows={top.map(({ name, share, orders }, index) => ({ key: `${index}-${name}`, name, value: share, text: formatPercent(share), note: countOf(orders, "pedido") }))} />
          {top.length > 0 ? (
            <p className="ah-say">
              Tus 3 mayores son el <b>{formatPercent(first3)}</b> y los 10 mayores el <b>{formatPercent(first10)}</b>.
              {known >= NEEDS.cohorts && (dependsTooMuch ? " Es mucho: si uno se va, se nota." : " Está bien repartido: si uno se va, no te deja en problemas.")}
            </p>
          ) : <p className="ah-say">{isMixed ? "La mayoría de las órdenes todavía no tiene factura. Cuando la mitad la tenga sabrás de quién sale el dinero." : "Con las primeras órdenes verás quién te compra más."}</p>}
        </Panel>
      </div>
      <Panel title="Tus clientes por grupo" hint="Según cuánto y cuándo han pedido en el año">
        {known >= NEEDS.clients ? (
          <ul className="an-groups">
            {groups.map((group) => (
              <li key={group.key} className={group.key === "leaving" ? "is-leaving" : undefined}>
                <h3>{group.name}</h3>
                <strong>{group.clients}</strong>
                <p>{group.hint}</p>
                <b>{formatPercent(group.share)} de {of}</b>
                {group.key === "leaving" && group.clients > 0 && <button type="button" className="op-link" onClick={onLeaving}>Ver quiénes son</button>}
              </li>
            ))}
          </ul>
        ) : <NotYet known={known} needs={NEEDS.clients} text="Con 2 meses se sabe quién vuelve y quién se pierde." />}
      </Panel>
      <Panel title="Cuántos nuevos se quedan" hint="De los que pidieron por primera vez cada mes, cuántos volvieron">
        {known >= NEEDS.cohorts ? (
          <table className="an-table an-cohorts">
            <thead><tr><th scope="col">Llegaron en</th><th scope="col">Nuevos</th>{DAYS_BACK.map((days) => <th key={days} scope="col">En {days} días</th>)}</tr></thead>
            <tbody>
              {cohorts.map((cohort) => (
                <tr key={cohort.key}>
                  <th scope="row">{cohort.name}</th>
                  <td>{cohort.clients}</td>
                  {cohort.back.map((share, index) => (
                    <td key={DAYS_BACK[index]}>{share === null ? <span className="an-cell is-empty">Falta</span> : <span className="an-cell" style={{ "--cg-heat": `${Math.round(share * 100)}%` }}>{formatPercent(share)}</span>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : <NotYet known={known} needs={NEEDS.cohorts} text="Con 4 meses se sabe cuántos nuevos se quedan." />}
      </Panel>
    </>
  );
}
