// Materiales of the admin: the production catalogue, materials and finishes in one list. The page owns the data and the
// forms; this module lists them and opens the activity of each one.
import { useState } from "react";
import { DesignerQuickFilter } from "../orders/DesignerOrderTypeFilter";
import WorkbenchDataTable from "../workbench/WorkbenchDataTable";
import WorkbenchListSection from "../workbench/WorkbenchListSection";
import usePagedRows from "../../hooks/usePagedRows";
import { Icons } from "../../utils/icons";
import { normalizeText } from "../../utils/constants";

const CATALOGS = {
  materials: { label: "Materiales", title: "Materiales", icon: Icons.Package, noun: "material", empty: "No hay materiales registrados." },
  terminations: { label: "Terminaciones", title: "Terminaciones", icon: Icons.Paintbrush, noun: "terminación", empty: "No hay terminaciones registradas." },
};

const formatDate = (value) => (value ? new Date(value).toLocaleDateString("es-DO", { day: "2-digit", month: "short", year: "numeric" }) : "—");

// actions: { materials: { onAdd, onEdit, onDelete, onActivity }, terminations: { ... } }
export default function AdminMaterialsModule({ materials, terminations, areas, loading, error, onRetry, actions }) {
  const [catalogId, setCatalogId] = useState("materials");
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("all");
  const catalog = CATALOGS[catalogId];
  const { onAdd, onEdit, onDelete, onActivity } = actions[catalogId];
  const query = normalizeText(search);
  const filtered = Boolean(search) || area !== "all";
  const matches = (item) => normalizeText(item.name).includes(query) && (area === "all" || item.production_area_code === area);
  const found = { materials: materials.filter(matches), terminations: terminations.filter(matches) };
  const { rows, pagination } = usePagedRows(found[catalogId], `${catalogId}|${query}|${area}`);
  const areaLabel = (code) => areas.find((item) => item.code === code)?.label || "Sin clasificar";
  const waiting = loading && materials.length === 0 && terminations.length === 0;

  const columns = [
    { id: "name", header: "Nombre", className: "td-name", render: (item) => item.name },
    { id: "area", header: "Área de producción", render: (item) => <span className={`acm-badge ${item.production_area_code ? "info" : "neutral"}`}>{areaLabel(item.production_area_code)}</span> },
    { id: "created", header: "Registro", className: "td-date", hideBelow: "phone", render: (item) => formatDate(item.created_at) },
  ];

  return (
    <WorkbenchListSection
      kicker="Catálogo de producción"
      title={catalog.title}
      action={<button type="button" className="pa-btn primary" onClick={onAdd}><Icons.Plus /> Registrar {catalog.noun}</button>}
      pagination={found[catalogId].length > 0 ? pagination : null}
      filters={{
        search,
        onSearchChange: setSearch,
        searchPlaceholder: "Buscar por nombre...",
        searchLabel: "Buscar en el catálogo",
        countIcon: false,
        resultCount: found[catalogId].length,
        showClear: filtered,
        onClear: () => { setSearch(""); setArea("all"); },
        categories: Object.entries(CATALOGS).map(([id, { label, icon }]) => ({ id, label, icon, count: found[id].length })),
        activeCategory: catalogId,
        onCategoryChange: setCatalogId,
        categoriesLabel: "Catálogo",
        countsPending: waiting,
        countsFailed: Boolean(error),
      }}
      quickFilters={(
        <DesignerQuickFilter
          prefix="Área"
          heading="Área de producción"
          icon={Icons.Package}
          options={[{ value: "all", label: "Todas las áreas", triggerLabel: "Todas" }, ...areas.map(({ code, label }) => ({ value: code, label }))]}
          value={area}
          onChange={setArea}
          viewportBounded
        />
      )}
    >
      <WorkbenchDataTable
        columns={columns}
        rows={rows}
        renderActions={(item) => (
          <>
            <button type="button" className="table-action-btn view" title={`Ver actividad de ${item.name}`} aria-label={`Ver actividad de ${item.name}`} onClick={(event) => onActivity(item, event.currentTarget)}><Icons.Eye /></button>
            <button type="button" className="table-action-btn edit" title={`Editar ${catalog.noun}`} aria-label={`Editar ${item.name}`} onClick={() => onEdit(item)}><Icons.Edit /></button>
            <button type="button" className="table-action-btn cancel" title={`Eliminar ${catalog.noun}`} aria-label={`Eliminar ${item.name}`} onClick={() => onDelete(item)}><Icons.Trash /></button>
          </>
        )}
        loading={waiting}
        loadingLabel="Cargando catálogo..."
        error={error}
        onRetry={onRetry}
        emptyMessage={filtered ? "Nada coincide con los filtros." : catalog.empty}
      />
    </WorkbenchListSection>
  );
}
