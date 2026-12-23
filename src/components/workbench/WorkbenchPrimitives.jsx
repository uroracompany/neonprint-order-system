// Shared building blocks of the order workbench, extracted from the Designer page (plan
// 20261216-seller-semiadmin-admin-modules, stage 1A) so Sales can use the same look. They keep the Designer's class
// names (pd-*, ps-*) and its stylesheets on purpose: the Designer must look exactly as before.
import { Icons } from "../../utils/icons";
import "../../css-components/page-seller.css";
import "../../css-components/page-designer.css";

const WORKBENCH_METRIC_ACCENTS = [
  { color: "#0f1e40", bg: "#F1F5F9", glow: "#F1F5F9" },
  { color: "#1E40AF", bg: "#dbeafe", glow: "#dbeafe" },
  { color: "#EF4444", bg: "#FEE2E2", glow: "#FEE2E2" },
  { color: "#F97316", bg: "#FFF7ED", glow: "#FFF7ED" },
];

// ADR 0008: each section adapts the card with props. `accents` is the section palette ([{ color, bg, glow? }]) and
// `section` adds its class prefix next to the shared one (Caja: "pq" -> pq-metric-card, pq-metric-icon...).
export function WorkbenchMetricCard({ icon, label, value, sub, subColor, accentIdx = 0, accents = WORKBENCH_METRIC_ACCENTS, section, onClick }) {
  const acc = accents[accentIdx] || accents[0];
  const withSection = (name) => (section ? `pd-${name} ${section}-${name}` : `pd-${name}`);
  // With `onClick` the card opens its list, so it is a button; spans keep the button's content valid HTML.
  const Card = onClick ? "button" : "div";
  const Part = onClick ? "span" : "div";
  return (
    <Card className={`${withSection("metric-card")}${onClick ? " pd-metric-card--action" : ""}`} {...(onClick ? { type: "button", onClick } : {})}>
      <Part className="pd-metric-glow" style={{ background: acc.glow || acc.bg }} />
      <Part className={withSection("metric-icon")} style={{ background: acc.bg, color: acc.color }}>
        {icon}
      </Part>
      <Part className="pd-metric-copy">
        <Part className={withSection("metric-value")}>{value}</Part>
        <Part className={withSection("metric-label")}>{label}</Part>
        {sub && <Part className={withSection("metric-sub")} style={{ color: subColor || acc.color }}>{sub}</Part>}
      </Part>
    </Card>
  );
}

// `prefix` is the section's skeleton class prefix (Diseño/Ventas "pd", Caja "pq"); the shapes are the same.
export function WorkbenchSkeletonLine({ className = "", prefix = "pd" }) {
  return <span className={`${prefix}-skeleton-shape ${className}`} aria-hidden="true" />;
}

export function WorkbenchVoucherSkeleton({ overlay = false }) {
  return (
    <div className={`pd-preview-skeleton${overlay ? " pd-preview-skeleton--overlay" : ""}`} aria-busy="true">
      <WorkbenchSkeletonLine className="pd-preview-skeleton__image" />
      <span className="pd-sr-only" role="status" aria-live="polite">Cargando voucher...</span>
    </div>
  );
}

// A skeleton shape with the section prefix; plain helper (not a component) so React keeps the same element types.
const skeletonLine = (prefix, className, key) => <WorkbenchSkeletonLine key={key} prefix={prefix} className={className} />;

export function WorkbenchOrderTableSkeleton({ rows, columns, prefix = "pd", label = "Cargando órdenes..." }) {
  return (
    <>
      <tr className={`${prefix}-sr-only`}><td colSpan={columns}><span role="status" aria-live="polite">{label}</span></td></tr>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr className={`${prefix}-skeleton-row`} aria-hidden="true" key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <td key={columnIndex}>
              {columnIndex === 0
                ? <div className={`${prefix}-skeleton-client`}>{skeletonLine(prefix, `${prefix}-skeleton-avatar`)}{skeletonLine(prefix, `${prefix}-skeleton-line ${prefix}-skeleton-line--client`)}</div>
                : columnIndex === columns - 1
                  ? skeletonLine(prefix, `${prefix}-skeleton-action`)
                  : skeletonLine(prefix, `${prefix}-skeleton-line ${prefix}-skeleton-line--cell-${columnIndex}`)}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

// Diseño/Ventas cards end with a footer (date + 2 actions); Caja cards end with their action row (`footerDate={false}`,
// `actions={3}`).
export function WorkbenchOrderCardsSkeleton({ count = 10, prefix = "pd", footerDate = true, actions = 2 }) {
  const actionLines = Array.from({ length: actions }, (_, index) => skeletonLine(prefix, `${prefix}-skeleton-action`, index));
  return (
    <div className={`ps-cards-grid ${prefix}-skeleton-region`} aria-busy="true" aria-label="Cargando órdenes">
      <span className={`${prefix}-sr-only`} role="status" aria-live="polite">Cargando órdenes...</span>
      {Array.from({ length: count }, (_, index) => (
        <article className={`ps-order-card ${prefix}-order-card-skeleton`} aria-hidden="true" key={index}>
          <div className="ps-order-card-client">{skeletonLine(prefix, `${prefix}-skeleton-avatar`)}<div className="ps-order-card-client-main">{skeletonLine(prefix, `${prefix}-skeleton-line ${prefix}-skeleton-line--client`)}<div className="ps-order-card-client-badges">{skeletonLine(prefix, `${prefix}-skeleton-pill`)}</div></div></div>
          <div className="ps-order-card-fields">{[0, 1, 2, 3].map((field) => <div className="ps-order-card-field" key={field}>{skeletonLine(prefix, `${prefix}-skeleton-line ${prefix}-skeleton-line--label`)}{skeletonLine(prefix, `${prefix}-skeleton-line ${prefix}-skeleton-line--value`)}</div>)}</div>
          {footerDate
            ? <div className="ps-order-card-footer">{skeletonLine(prefix, `${prefix}-skeleton-line ${prefix}-skeleton-line--date`)}<div className="ps-order-card-actions">{actionLines}</div></div>
            : <div className={`ps-order-card-actions ${prefix}-order-card-skeleton-actions`}>{actionLines}</div>}
        </article>
      ))}
    </div>
  );
}

export function WorkbenchOrdersLoadError({ onRetry, message = "No se pudieron cargar las órdenes." }) {
  return <div className="pd-orders-load-error" role="alert"><span>{message}</span><button type="button" onClick={onRetry}>Reintentar</button></div>;
}

export function WorkbenchHistorySkeleton() {
  return (
    <section className="order-detail-section designer-order-modal__history pd-history-skeleton" aria-busy="true" aria-label="Historial de participación" style={{ background: "var(--surface)", padding: 16, marginBottom: 18 }}>
      <p><Icons.Clock /> Historial de Participación</p>
      <span className="pd-sr-only" role="status" aria-live="polite">Cargando historial...</span>
      {[0, 1, 2].map((item) => <div className="pd-history-skeleton-row" aria-hidden="true" key={item}><WorkbenchSkeletonLine className="pd-history-skeleton-icon" /><div><WorkbenchSkeletonLine className="pd-skeleton-line pd-history-skeleton-name" /><WorkbenchSkeletonLine className="pd-skeleton-line pd-history-skeleton-description" /><WorkbenchSkeletonLine className="pd-skeleton-line pd-history-skeleton-date" /></div></div>)}
    </section>
  );
}

export function WorkbenchReturnedBadge({ compact = false, title = "Orden devuelta por caja" }) {
  return (
    <span className={`ps-returned-badge${compact ? " compact" : ""}`} title={title || undefined}>
      Devuelta
    </span>
  );
}

export function WorkbenchAttachmentIndicator({ compact = false }) {
  return (
    <span
      className={`pd-attachment-indicator${compact ? " compact" : ""}`}
      title="Esta orden tiene archivos adjuntos"
      aria-label="Esta orden tiene archivos adjuntos"
    >
      <Icons.File />
      {!compact && <span>Adjuntos</span>}
    </span>
  );
}
