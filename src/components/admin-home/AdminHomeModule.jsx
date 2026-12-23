// Inicio of the admin: what needs action today, where the orders are, and the totals of a period.
import { useState } from "react";
import useAdminHomeSummary from "../../hooks/useAdminHomeSummary";
import { StatusBadge } from "../ui/Badge";
import WorkbenchPanel from "../workbench/WorkbenchPanel";
import { WorkbenchMetricCard, WorkbenchSkeletonLine } from "../workbench/WorkbenchPrimitives";
import { getOrderStatusConfig } from "../../utils/constants";
import { getAttentionLabel } from "../../utils/orderAttention";
import { toUserMessage } from "../../utils/userFacingError";
import { Icons } from "../../utils/icons";
import "./AdminHomeModule.css";

const PERIODS = [
  { id: "today", label: "Hoy", title: "Hoy" },
  { id: "week", label: "Semana", title: "Esta semana" },
  { id: "month", label: "Mes", title: "Este mes" },
  { id: "year", label: "Año", title: "Este año" },
];

const PERIOD_TOTALS = [
  { key: "created", label: "Creadas" },
  { key: "delivered", label: "Entregadas" },
  { key: "cancelled", label: "Canceladas" },
  { key: "returned", label: "Devueltas a una etapa anterior" },
];

const STAGES = [
  { status: "Pending", label: "Ventas" },
  { status: "in_Design", label: "Diseño" },
  { status: "in_Quote", label: "Caja" },
  { status: "in_Production", label: "Producción" },
  { status: "in_Termination", label: "Terminación" },
  { status: "in_Completed", label: "Lista para entregar" },
];

const METRIC_ACCENTS = [
  { color: "#1E40AF", bg: "#dbeafe" },
  { color: "#DC2626", bg: "#FEE2E2" },
  { color: "#C2410C", bg: "#FFF7ED" },
  { color: "#0f1e40", bg: "#F1F5F9" },
];

const describeReceivable = ({ unpaid, partial, credit }) => (
  [unpaid && `${unpaid} sin pago`, partial && `${partial} parcial`, credit && `${credit} a crédito`].filter(Boolean).join(" · ")
  || "Todo está pagado"
);

const buildMetrics = (summary) => [
  { target: { view: "in_progress" }, icon: <Icons.FileText />, label: "En curso", sub: "De Ventas a Terminación", value: summary?.in_progress },
  { target: { view: "overdue" }, icon: <Icons.AlertCircle />, label: "Atrasadas", sub: "Pasó su fecha de entrega", value: summary?.overdue },
  { target: { view: "stalled" }, icon: <Icons.Clock />, label: "Sin moverse", sub: "Más de 7 días en la etapa", value: summary?.stalled },
  { target: { view: "all", payment: "receivable" }, icon: <Icons.Money />, label: "Por cobrar", sub: summary ? describeReceivable(summary.receivable) : "Sin pagar por completo", value: summary?.receivable.total },
];

function AttentionRow({ item, onOpenOrder }) {
  const { order } = item;
  const clientName = order.client_name || "Cliente sin nombre";
  const overdue = item.days_overdue > 0;
  return (
    <li className="ah-attention__row">
      <div className="ah-attention__client">
        <strong>{clientName}</strong>
        <span>#{String(order.id).slice(0, 8).toUpperCase()} · {item.seller_name || "Sin vendedor"}</span>
      </div>
      <StatusBadge status={order.status} className="ps-badge" showDot={false} bordered />
      <span className={overdue ? "ah-attention__reason is-overdue" : "ah-attention__reason"}>
        {getAttentionLabel({ daysOverdue: item.days_overdue, daysStalled: item.days_stalled })}
      </span>
      <button type="button" className="ah-button" aria-label={`Resolver la orden de ${clientName}`} onClick={() => onOpenOrder(order)}>Resolver</button>
    </li>
  );
}

export default function AdminHomeModule({ userId, onOpenOrder, onShowOrders }) {
  const [period, setPeriod] = useState("month");
  const { summary, error, updating, refresh } = useAdminHomeSummary({ userId, period });
  const loading = !summary && !error;
  const show = (value) => (loading ? <WorkbenchSkeletonLine className="ah-skeleton-value" /> : value ?? "—");
  const highestStage = Math.max(1, ...Object.values(summary?.stages || {}));
  const attention = summary?.attention;

  return (
    <section className="ah-home" aria-label="Inicio" aria-busy={loading}>
      {loading && <span className="pd-sr-only" role="status">Cargando Inicio...</span>}
      {error && (
        <div className="ah-error" role="alert">
          <span>
            {toUserMessage(error, "No se pudo cargar Inicio.", { context: "admin-home" }).message}
            {summary ? " Los números pueden estar desactualizados." : ""}
          </span>
          <button type="button" className="ah-button" onClick={() => refresh()}>Reintentar</button>
        </div>
      )}

      <div className="pd-metrics ah-metrics">
        {buildMetrics(summary).map(({ target, value, ...metric }, index) => (
          <WorkbenchMetricCard key={metric.label} {...metric} value={show(value)} accents={METRIC_ACCENTS} accentIdx={index} onClick={() => onShowOrders(target)} />
        ))}
      </div>

      <div className="ah-columns">
        <WorkbenchPanel
          eyebrow="Hoy"
          title="Requieren tu atención"
          action={attention?.total > 0 && (
            <button type="button" className="ah-link" onClick={() => onShowOrders({ view: "attention" })}>Ver todas ({attention.total})</button>
          )}
        >
          {loading && [0, 1, 2].map((row) => <WorkbenchSkeletonLine key={row} className="ah-skeleton-row" />)}
          {attention?.total === 0 && <p className="ah-empty">Ninguna orden está atrasada ni detenida.</p>}
          {attention?.items.length > 0 && (
            <ul className="ah-attention">
              {attention.items.map((item) => <AttentionRow key={item.order.id} item={item} onOpenOrder={onOpenOrder} />)}
            </ul>
          )}
        </WorkbenchPanel>

        <WorkbenchPanel eyebrow="Ahora" title="Órdenes por etapa">
          <ul className="ah-stages">
            {STAGES.map(({ status, label }) => {
              const count = summary?.stages[status];
              return (
                <li key={status}>
                  <button type="button" className="ah-stage" onClick={() => onShowOrders({ view: "all", status })}>
                    <span>{label}</span>
                    <span className="ah-stage__track" aria-hidden="true">
                      <span style={{ width: `${((count || 0) / highestStage) * 100}%`, background: getOrderStatusConfig(status).dot }} />
                    </span>
                    <strong>{show(count)}</strong>
                  </button>
                </li>
              );
            })}
          </ul>
        </WorkbenchPanel>
      </div>

      <WorkbenchPanel
        eyebrow="Rendimiento"
        title={PERIODS.find((item) => item.id === period).title}
        action={(
          <div className="ah-periods" role="group" aria-label="Período">
            {PERIODS.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}>{label}</button>
            ))}
          </div>
        )}
      >
        <dl className="ah-totals" aria-busy={updating}>
          {PERIOD_TOTALS.map(({ key, label }) => (
            <div key={key}><dt>{label}</dt><dd>{updating ? <WorkbenchSkeletonLine className="ah-skeleton-value" /> : show(summary?.period[key])}</dd></div>
          ))}
        </dl>
      </WorkbenchPanel>
    </section>
  );
}
