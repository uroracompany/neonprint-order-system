// Search, view, categories and filters of a list.
// - categories: [{ id, label, count }]
// - groups: [{ id, title, value, defaultValue, options: [{ value, label }], searchable }]; `searchable` is for long
//   lists (clients), which open as a select with its own search.
// - onFilter(id, value) changes a group; the applied ones also show as chips that remove them.
import { useId, useState } from "react";
import { FilterSelect } from "../../ui/FilterSelect";
import BoardIcon from "./BoardIcon";
import "./OrderBoard.css";

const VIEWS = [
  { id: "table", label: "Ver en tabla", icon: "table" },
  { id: "cards", label: "Ver en cartas", icon: "cards" },
];

export default function OrderToolbar({
  search,
  onSearchChange,
  searchPlaceholder,
  viewMode,
  onViewModeChange,
  categories,
  activeCategory,
  onCategoryChange,
  groups,
  onFilter,
  onClear,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const applied = groups.filter((group) => group.value !== group.defaultValue);
  const filtersLabel = applied.length ? `Filtros (${applied.length})` : "Filtros";
  const otherView = VIEWS.find((view) => view.id !== viewMode);

  return (
    <section className="ob-toolbar" aria-label="Buscar y filtrar">
      <div className="ob-toolbar__row">
        <label className="ob-search">
          <BoardIcon name="search" size={20} />
          <input type="search" aria-label="Buscar órdenes" placeholder={searchPlaceholder} value={search} onChange={(event) => onSearchChange(event.target.value)} />
        </label>
        <button
          type="button"
          className="ob-pill ob-pill--filters"
          aria-label={filtersLabel}
          aria-expanded={filtersOpen}
          aria-controls={filtersOpen ? filtersId : undefined}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <BoardIcon name="filter" />
          <span>{filtersLabel}</span>
        </button>
        <button type="button" className="ob-pill ob-pill--view" aria-label={otherView.label} onClick={() => onViewModeChange(otherView.id)}>
          <BoardIcon name={otherView.icon} />
        </button>
        <div className="ob-views" role="group" aria-label="Forma de ver las órdenes">
          {VIEWS.map((view) => (
            <button key={view.id} type="button" aria-label={view.label} title={view.label} aria-pressed={viewMode === view.id} onClick={() => onViewModeChange(view.id)}>
              <BoardIcon name={view.icon} />
            </button>
          ))}
        </div>
      </div>

      <div className="ob-toolbar__row ob-toolbar__categories" role="group" aria-label="Categorías de órdenes">
        {categories.map((category) => (
          <button key={category.id} type="button" className="ob-pill" aria-pressed={activeCategory === category.id} onClick={() => onCategoryChange(category.id)}>
            {category.label} <span className="ob-pill__count">{category.count}</span>
          </button>
        ))}
      </div>

      {filtersOpen && (
        <div className="ob-filters" id={filtersId}>
          {groups.map((group) => (
            <div key={group.id} role="group" aria-label={group.title}>
              <h3>{group.title}</h3>
              {group.searchable ? (
                <FilterSelect
                  label={group.title}
                  value={group.value}
                  options={group.options}
                  onChange={(value) => onFilter(group.id, value)}
                  isActive={group.value !== group.defaultValue}
                  searchable
                />
              ) : (
                <div className="ob-filters__options">
                  {group.options.map((option) => (
                    <button key={option.value} type="button" className="ob-pill" aria-pressed={group.value === option.value} onClick={() => onFilter(group.id, option.value)}>
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {applied.length > 0 && (
        <div className="ob-toolbar__row ob-toolbar__chips">
          {applied.map((group) => {
            const label = `${group.title}: ${group.options.find((option) => option.value === group.value)?.label || group.value}`;
            return (
              <button key={group.id} type="button" className="ob-chip" aria-label={`Quitar filtro ${label}`} onClick={() => onFilter(group.id, group.defaultValue)}>
                {label}
                <BoardIcon name="close" size={14} strokeWidth={3} />
              </button>
            );
          })}
          <button type="button" className="ob-link" onClick={onClear}>Quitar filtros</button>
        </div>
      )}
    </section>
  );
}
