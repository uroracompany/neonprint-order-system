// Shared filter bar of the order workbench (stage 1A of plan 20261216-seller-semiadmin-admin-modules). Same markup and
// classes the Designer page used inline: search + result count + "Limpiar filtros" on the first row, then the order
// categories with their counters, followed by the module's own quick filters (children).
import { createElement } from "react";
import { Icons } from "../../utils/icons";
import { WorkbenchSkeletonLine } from "./WorkbenchPrimitives";
import "../../css-components/page-designer.css";

// categories: [{ id, label, icon, count }]. Counters show a skeleton while the first load runs and "—" if it failed.
export default function WorkbenchFilters({
  search,
  onSearchChange,
  searchPlaceholder = "Buscar por cliente, ID o descripción...",
  resultCount,
  showClear = false,
  onClear,
  categories = [],
  activeCategory,
  onCategoryChange,
  countsPending = false,
  countsFailed = false,
  categoriesLabel = "Categorías de órdenes",
  children = null,
}) {
  return (
    <div className="pp-filters">
      <div className="pd-filter-toolbar-row">
        <label className="pp-filter-control pp-filter-search">
          <Icons.Search />
          <input
            type="search"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {search && (
            <button type="button" onClick={() => onSearchChange("")} aria-label="Limpiar búsqueda">
              <Icons.X />
            </button>
          )}
        </label>
        <span className="pp-filters-count"><Icons.Clipboard /> {resultCount} resultado{resultCount !== 1 ? "s" : ""}</span>
        {showClear && (
          <button type="button" className="pd-clear-filters" onClick={onClear}>
            Limpiar filtros
          </button>
        )}
      </div>

      <div className="pd-filter-switch-row">
        <div className="pp-workbench-tabs" role="group" aria-label={categoriesLabel}>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={activeCategory === category.id ? "active" : ""}
              onClick={() => onCategoryChange(category.id)}
              aria-pressed={activeCategory === category.id}
            >
              {createElement(category.icon)}<span>{category.label}</span>
              <strong>{countsPending ? <WorkbenchSkeletonLine className="pd-skeleton-counter" /> : countsFailed ? "—" : category.count}</strong>
            </button>
          ))}
          {children}
        </div>
      </div>
    </div>
  );
}
