// Parts of the workbench order detail (stage 1A of plan 20261216-seller-semiadmin-admin-modules): the section tabs with
// keyboard navigation, their panels and the next-action banner. Same markup and classes the Designer detail used
// inline; each module decides the tabs, the panel content and the banner rules.
import "../../css-components/page-designer.css";

const TAB_KEYS = ["ArrowLeft", "ArrowRight", "Home", "End"];

// tabs: [[id, label], ...]. Arrow keys move between tabs, Home/End jump to the first/last one (WAI-ARIA tabs).
export function WorkbenchDetailTabs({ tabs, activeTab, onChange, idPrefix, label = "Secciones de la orden" }) {
  return (
    <div className="designer-order-tabs" role="tablist" aria-label={label}
      onKeyDown={(event) => {
        if (!TAB_KEYS.includes(event.key) || event.target.getAttribute("role") !== "tab") return;
        const tabButtons = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
        const index = tabButtons.indexOf(event.target);
        const next = event.key === "Home" ? 0 : event.key === "End" ? tabButtons.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + tabButtons.length) % tabButtons.length;
        event.preventDefault();
        tabButtons[next].focus();
        tabButtons[next].click();
      }}>
      {tabs.map(([tab, tabLabel]) => (
        <button key={tab} type="button" role="tab" id={`${idPrefix}-tab-${tab}`}
          aria-selected={activeTab === tab} aria-controls={`${idPrefix}-panel-${tab}`}
          tabIndex={activeTab === tab ? 0 : -1} onClick={() => onChange(tab)}>
          {tabLabel}
        </button>
      ))}
    </div>
  );
}

// The panel stays in the DOM (hidden) so the tab keeps its aria-controls target. Its content renders only when active,
// unless keepMounted is set: the Designer's files tab stays mounted so an upload in progress survives a tab change.
export function WorkbenchTabPanel({ tab, activeTab, idPrefix, keepMounted = false, children }) {
  const active = activeTab === tab;
  return (
    <div className={`designer-order-tab-panel${active ? " is-active" : ""}`} role="tabpanel" id={`${idPrefix}-panel-${tab}`} aria-labelledby={`${idPrefix}-tab-${tab}`}
      tabIndex={active ? 0 : -1} hidden={!active}>
      {(active || keepMounted) && children}
    </div>
  );
}

// action: { id, tone, title, detail, cta? } as returned by a module's next-action rules (getDesignerNextAction…).
export function WorkbenchNextActionBanner({ action, onRun, disabled = false, ctaLabel }) {
  if (!action) return null;
  return (
    <section
      className={`designer-order-detail-missing-files designer-order-detail-next-action is-${action.tone}`}
      role={action.tone === "danger" ? "alert" : "status"}
      aria-label="Siguiente acción de la orden"
      data-next-action={action.id}
    >
      <div className="designer-order-detail-missing-files__copy">
        <strong>{action.title}</strong>
        <span>{action.detail}</span>
      </div>
      {action.cta && onRun && (
        <button type="button" onClick={onRun} disabled={Boolean(disabled)}>
          {ctaLabel || action.cta.label}
        </button>
      )}
    </section>
  );
}
