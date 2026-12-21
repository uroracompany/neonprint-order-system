// Table / cards switch of the order workbench (ADR 0008). One component for every section; each passes its own
// wrapper class (Diseño/Ventas "pp-workbench-view-toggle", Caja "pq-workbench-view-toggle"), label and button order.
const TableIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></svg>
);
const CardsIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>
);

const VIEW_OPTIONS = [
  { mode: "table", title: "Vista de tabla", icon: TableIcon },
  { mode: "cards", title: "Vista de tarjetas", icon: CardsIcon },
];

export default function WorkbenchViewToggle({ mode, onChange, className = "pp-workbench-view-toggle", label = "Modo de vista" }) {
  return (
    <div className={className} aria-label={label}>
      {VIEW_OPTIONS.map(({ mode: option, title, icon }) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={mode === option ? "active" : ""}
          title={title}
          aria-label={title}
          aria-pressed={mode === option}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}
