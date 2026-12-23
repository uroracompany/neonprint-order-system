// Category tabs with counters of the order workbench (ADR 0008): Diseño/Ventas categories, Caja order filters and
// Créditos tabs. `categories`: [{ id, label, icon, count }]; `icon` may be a component or an element. Without a count
// (and outside loading/failed states) the counter is not rendered. `className` adds the section classes, `children`
// adds the section's quick filters after the tabs.
import { createElement, isValidElement } from "react";
import { WorkbenchSkeletonLine } from "./WorkbenchPrimitives";

export default function WorkbenchCategoryTabs({
  categories = [],
  activeCategory,
  onCategoryChange,
  label = "Categorías de órdenes",
  className = "",
  countsPending = false,
  countsFailed = false,
  skeletonPrefix = "pd",
  children = null,
}) {
  return (
    <div className={className ? `${className} pp-workbench-tabs` : "pp-workbench-tabs"} role="group" aria-label={label}>
      {categories.map((category) => {
        const active = activeCategory === category.id;
        const showCount = countsPending || countsFailed || category.count !== undefined;
        return (
          <button
            key={category.id}
            type="button"
            className={active ? "active" : ""}
            onClick={() => onCategoryChange(category.id)}
            aria-pressed={active}
          >
            {isValidElement(category.icon) ? category.icon : category.icon ? createElement(category.icon) : null}<span>{category.label}</span>
            {showCount && <strong>{countsPending ? <WorkbenchSkeletonLine prefix={skeletonPrefix} className={`${skeletonPrefix}-skeleton-counter`} /> : countsFailed ? "—" : category.count}</strong>}
          </button>
        );
      })}
      {children}
    </div>
  );
}
