// Shared filter bar of the order workbench (ADR 0008; extracted from Designer in stage 1A of plan
// 20261216-seller-semiadmin-admin-modules, extended for Caja in stage 3 of plan 20261221-caja-reusable-components).
// Search + result count + "Limpiar filtros" on the first row, then the categories with their counters, followed by
// the module's own quick filters (children). Each section adapts it by props:
// - `section`: the row layout and skeleton prefix ("pd" Diseño/Ventas, "pq" Caja) while the page stylesheets differ;
// - `className` / `categoriesClassName`: the section's classes on the bar and on the category group;
// - `countContent`, `countIcon`, `countLive`: what the counter says (e.g. "3 clientes", a skeleton while loading);
// - `compact`: only the search field and the categories, without the counter row (Créditos client panel).
import { Icons } from "../../utils/icons";
import WorkbenchCategoryTabs from "./WorkbenchCategoryTabs";
import "../../css-components/page-designer.css";

const FILTER_SECTIONS = {
  pd: { row: "pd-filter-toolbar-row", switchRow: "pd-filter-switch-row", skeletonPrefix: "pd" },
  pq: { row: "pd-search-row", switchRow: null, skeletonPrefix: "pq" },
};

// categories: [{ id, label, icon, count }]. Counters show a skeleton while the first load runs and "—" if it failed.
export default function WorkbenchFilters({
  search,
  onSearchChange,
  searchPlaceholder = "Buscar por cliente, ID o descripción...",
  searchLabel,
  searchInputClassName,
  resultCount,
  countContent,
  countIcon = true,
  countLive = false,
  showClear = false,
  onClear,
  categories = [],
  activeCategory,
  onCategoryChange,
  countsPending = false,
  countsFailed = false,
  categoriesLabel = "Categorías de órdenes",
  categoriesClassName = "",
  section = "pd",
  className = "",
  compact = false,
  children = null,
}) {
  const layout = FILTER_SECTIONS[section] || FILTER_SECTIONS.pd;
  const searchField = (
    <label className="pp-filter-control pp-filter-search">
      <Icons.Search />
      <input
        className={searchInputClassName}
        type="search"
        placeholder={searchPlaceholder}
        aria-label={searchLabel}
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
      />
      {search && (
        <button type="button" onClick={() => onSearchChange("")} aria-label="Limpiar búsqueda">
          <Icons.X />
        </button>
      )}
    </label>
  );
  const tabs = (
    <WorkbenchCategoryTabs
      className={categoriesClassName}
      categories={categories}
      activeCategory={activeCategory}
      onCategoryChange={onCategoryChange}
      label={categoriesLabel}
      countsPending={countsPending}
      countsFailed={countsFailed}
      skeletonPrefix={layout.skeletonPrefix}
    >
      {children}
    </WorkbenchCategoryTabs>
  );

  return (
    <div className={className ? `pp-filters ${className}` : "pp-filters"}>
      {compact ? searchField : (
        <div className={layout.row}>
          {searchField}
          <span className="pp-filters-count" aria-live={countLive ? "polite" : undefined}>
            {countIcon && <><Icons.Clipboard aria-hidden="true" />{" "}</>}
            {countContent ?? `${resultCount} resultado${resultCount !== 1 ? "s" : ""}`}
          </span>
          {showClear && (
            <button type="button" className="pd-clear-filters" onClick={onClear}>
              Limpiar filtros
            </button>
          )}
        </div>
      )}

      {layout.switchRow ? <div className={layout.switchRow}>{tabs}</div> : tabs}
    </div>
  );
}
