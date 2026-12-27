// Inicio: how the business goes. The money of the month and its goal, what is owed, what needs care today, where the sales come
// from and how the orders move.
// - business: presentBusiness, or null while it loads. failed, onRetry: it could not be read.
// - views: presentAdminOrder of every order; null while they load.
// - onMonth(month), onGoal(), onGo(place): getCareCards says what a place is.
import { useMemo, useState } from "react";
import { getCareCards, getStageRows } from "../../utils/adminHomeView";
import { SOURCES, countOf, formatThousands } from "../../utils/businessSummaryView";
import { formatMoney } from "../../utils/money";
import HorizontalBars from "../charts/HorizontalBars";
import MonthColumns, { MonthColumnsKey } from "../charts/MonthColumns";
import SmallColumns from "../charts/SmallColumns";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import Segments from "../workbench/Segments";
import BusinessFigures from "./BusinessFigures";
import BusinessHero from "./BusinessHero";
import BuyersPanel from "./BuyersPanel";
import CareCards from "./CareCards";
import Panel from "./Panel";
import "../workbench/orderpage/OrderPage.css";
import "./Admin.css";
import "./AdminHome.css";

const MONEY_NAMES = ["Facturado", "Cobrado"];

function HomeLoading() {
  return (
    <div className="ob-root ah" role="status" aria-label="Cargando los números del negocio">
      <div className="ah-top"><i className="ob-skeleton ah-blank" /><i className="ob-skeleton ah-blank" /></div>
      <div className="ah-pair"><i className="ob-skeleton ah-blank" /><i className="ob-skeleton ah-blank" /></div>
    </div>
  );
}

export default function AdminHome({ business, failed, views, isReading, onRetry, onMonth, onGoal, onGo }) {
  const [source, setSource] = useState("client");
  const stages = useMemo(() => views && getStageRows(views), [views]);
  const care = useMemo(() => (views && business ? getCareCards(views, business) : []), [business, views]);

  if (failed) {
    return (
      <div className="ob-root">
        <BoardMessage icon="offline" tone="returned" title="No pudimos cargar los números" text="Revisa tu conexión a internet y vuelve a intentarlo." actions={[{ label: "Reintentar", onClick: onRetry }]} />
      </div>
    );
  }
  if (!business) return <HomeLoading />;

  const { sources, weeks } = business;
  const { rows, insight } = sources[source];
  const running = stages?.reduce((total, stage) => total + stage.value, 0) || 0;
  const hasWeekNames = Boolean(weeks[0]?.label);
  return (
    <div className="ob-root ah" aria-busy={isReading}>
      <div className="ah-top">
        <BusinessHero hero={business.hero} hasMoney={business.hasMoney} onGoal={onGoal} onStart={() => onGo({ tab: "invoices" })} />
        <BusinessFigures figures={business.figures} />
      </div>
      <div className="ah-pair">
        <Panel title="Facturado y cobrado" hint={business.columns.length > 1 ? "Toca un mes para verlo completo" : "Cada mes se agrega solo"} aside={<MonthColumnsKey names={MONEY_NAMES} />}>
          <MonthColumns
            columns={business.columns}
            names={MONEY_NAMES}
            coming={business.coming}
            selected={business.month}
            onSelect={onMonth}
            format={formatMoney}
            formatScale={formatThousands}
          />
        </Panel>
        <Panel title="Lo que te deben" hint="Según los días desde la factura" aside={<button type="button" className="op-link" onClick={() => onGo({ tab: "credits" })}>Ver quiénes</button>}>
          <HorizontalBars rows={business.ages} ages />
          <p className="ah-say">
            {business.daysToCollect === null ? "Con un mes de facturas sabrás cuánto tardas en cobrar." : <>En promedio tardas <b>{countOf(business.daysToCollect, "día")}</b> en cobrar.</>}
          </p>
        </Panel>
      </div>
      {care.length > 0 && <Panel title="Para atender hoy"><CareCards cards={care} onGo={onGo} /></Panel>}
      <div className="ah-pair">
        <Panel title="De dónde viene la venta" hint={`Facturado en ${business.name}`} aside={<Segments label="Ver por" options={SOURCES} value={source} onChange={setSource} />}>
          {rows.length > 0 && <HorizontalBars key={source} rows={rows} />}
          <p className="ah-say">{insight}</p>
        </Panel>
        <BuyersPanel monthName={business.name} buyers={business.buyers} gone={business.gone} onSeeAll={() => onGo({ tab: "clients", filter: "gone" })} />
      </div>
      <div className="ah-pair">
        <Panel title="Órdenes en curso" hint={stages ? `${running} ahora mismo` : "Cargando…"}>
          {stages && <HorizontalBars rows={stages} onSelect={(stage) => onGo({ tab: "orders", scope: "run", stage })} />}
        </Panel>
        <Panel title="Órdenes nuevas por semana" hint={hasWeekNames ? "Cada semana con el lunes en que empieza" : "Sin contar las canceladas"}>
          {weeks.length > 0
            ? <SmallColumns items={weeks} marks={hasWeekNames ? "all" : "some"} label={`Órdenes nuevas en las últimas semanas: ${weeks.map((week) => week.value).join(", ")}`} />
            : <p className="ah-say">Aquí verás cuántas órdenes entran cada semana.</p>}
          {weeks.length > 0 && !hasWeekNames && <p className="ah-weeks"><span>Hace {weeks.length - 1} semanas</span><span>Esta semana</span></p>}
        </Panel>
      </div>
    </div>
  );
}
