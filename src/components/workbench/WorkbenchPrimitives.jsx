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

export function WorkbenchMetricCard({ icon, label, value, sub, accentIdx = 0 }) {
  const acc = WORKBENCH_METRIC_ACCENTS[accentIdx] || WORKBENCH_METRIC_ACCENTS[0];
  return (
    <div className="pd-metric-card">
      <div className="pd-metric-glow" style={{ background: acc.glow }} />
      <div className="pd-metric-icon" style={{ background: acc.bg, color: acc.color }}>
        {icon}
      </div>
      <div className="pd-metric-copy">
        <div className="pd-metric-value">{value}</div>
        <div className="pd-metric-label">{label}</div>
        {sub && <div className="pd-metric-sub" style={{ color: acc.color }}>{sub}</div>}
      </div>
    </div>
  );
}

export function WorkbenchSkeletonLine({ className = "" }) {
  return <span className={`pd-skeleton-shape ${className}`} aria-hidden="true" />;
}

export function WorkbenchVoucherSkeleton({ overlay = false }) {
  return (
    <div className={`pd-preview-skeleton${overlay ? " pd-preview-skeleton--overlay" : ""}`} aria-busy="true">
      <WorkbenchSkeletonLine className="pd-preview-skeleton__image" />
      <span className="pd-sr-only" role="status" aria-live="polite">Cargando voucher...</span>
    </div>
  );
}

export function WorkbenchOrderTableSkeleton({ rows, columns }) {
  return (
    <>
      <tr className="pd-sr-only"><td colSpan={columns}><span role="status" aria-live="polite">Cargando órdenes...</span></td></tr>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr className="pd-skeleton-row" aria-hidden="true" key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <td key={columnIndex}>
              {columnIndex === 0 ? <div className="pd-skeleton-client"><WorkbenchSkeletonLine className="pd-skeleton-avatar" /><WorkbenchSkeletonLine className="pd-skeleton-line pd-skeleton-line--client" /></div> :
                columnIndex === columns - 1
                  ? <WorkbenchSkeletonLine className="pd-skeleton-action" />
                  : <WorkbenchSkeletonLine className={`pd-skeleton-line pd-skeleton-line--cell-${columnIndex}`} />}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function WorkbenchOrderCardsSkeleton({ count = 10 }) {
  return (
    <div className="ps-cards-grid pd-skeleton-region" aria-busy="true" aria-label="Cargando órdenes">
      <span className="pd-sr-only" role="status" aria-live="polite">Cargando órdenes...</span>
      {Array.from({ length: count }, (_, index) => (
        <article className="ps-order-card pd-order-card-skeleton" aria-hidden="true" key={index}>
          <div className="ps-order-card-client"><WorkbenchSkeletonLine className="pd-skeleton-avatar" /><div className="ps-order-card-client-main"><WorkbenchSkeletonLine className="pd-skeleton-line pd-skeleton-line--client" /><div className="ps-order-card-client-badges"><WorkbenchSkeletonLine className="pd-skeleton-pill" /></div></div></div>
          <div className="ps-order-card-fields">{[0, 1, 2, 3].map((field) => <div className="ps-order-card-field" key={field}><WorkbenchSkeletonLine className="pd-skeleton-line pd-skeleton-line--label" /><WorkbenchSkeletonLine className="pd-skeleton-line pd-skeleton-line--value" /></div>)}</div>
          <div className="ps-order-card-footer"><WorkbenchSkeletonLine className="pd-skeleton-line pd-skeleton-line--date" /><div className="ps-order-card-actions"><WorkbenchSkeletonLine className="pd-skeleton-action" /><WorkbenchSkeletonLine className="pd-skeleton-action" /></div></div>
        </article>
      ))}
    </div>
  );
}

export function WorkbenchOrdersLoadError({ onRetry }) {
  return <div className="pd-orders-load-error" role="alert"><span>No se pudieron cargar las órdenes.</span><button type="button" onClick={onRetry}>Reintentar</button></div>;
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

export function WorkbenchReturnedBadge({ compact = false }) {
  return (
    <span className={`ps-returned-badge${compact ? " compact" : ""}`} title="Orden devuelta por caja">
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
