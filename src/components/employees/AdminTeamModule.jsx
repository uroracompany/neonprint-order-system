// Equipo of the admin: who works in the system. `detail` is the open employee or the team statistics, shown instead of
// the list so coming back keeps the search, the tab and the page.
import { useState } from "react";
import { DesignerQuickFilter } from "../orders/DesignerOrderTypeFilter";
import { RoleBadge } from "../ui/Badge";
import WorkbenchDataTable, { WorkbenchNameCell } from "../workbench/WorkbenchDataTable";
import WorkbenchListSection from "../workbench/WorkbenchListSection";
import usePagedRows from "../../hooks/usePagedRows";
import { Icons } from "../../utils/icons";
import { normalizeText } from "../../utils/constants";

const ROLE_FILTERS = [
  { value: "all", label: "Todos los roles", triggerLabel: "Todos" },
  { value: "admin", label: "Administrador" },
  { value: "semi_admin", label: "Semi-Administrador" },
  { value: "seller", label: "Vendedor" },
  { value: "designer", label: "Diseñador" },
  { value: "quote", label: "Caja" },
  { value: "digital_producer", label: "Producción Digital" },
  { value: "dtf_producer", label: "Producción DTF" },
  { value: "ploteo_producer", label: "Producción Ploteo" },
  { value: "delivery", label: "Entrega" },
];

export default function AdminTeamModule({ profiles, currentUserId, loading, error, onRetry, getUserName, isActive, onOpen, onEdit, onToggleActive, onCreate, onOpenStatistics, detail = null }) {
  const [search, setSearch] = useState("");
  const [tabId, setTabId] = useState("active");
  const [role, setRole] = useState("all");
  const tabs = [
    { id: "active", label: "Activos", title: "Empleados activos", icon: Icons.Check, matches: isActive },
    { id: "inactive", label: "Desactivados", title: "Empleados desactivados", icon: Icons.UserMinus, matches: (profile) => !isActive(profile) },
    { id: "all", label: "Todos", title: "Todo el equipo", icon: Icons.Users, matches: () => true },
  ];
  const tab = tabs.find((item) => item.id === tabId);
  const query = normalizeText(search);
  const filtered = Boolean(search) || role !== "all";
  const found = profiles.filter((profile) => (
    (role === "all" || profile.role === role)
    && (!query || [getUserName(profile), profile.email, profile.id].some((value) => normalizeText(value).includes(query)))
  ));
  const matching = found.filter(tab.matches);
  const { rows, pagination } = usePagedRows(matching, `${tabId}|${role}|${query}`);

  if (detail) return detail;

  const columns = [
    { id: "name", header: "Nombre", className: "td-name", render: (profile) => <WorkbenchNameCell name={getUserName(profile)} detail={profile.email || "Sin correo"} /> },
    { id: "role", header: "Rol", render: (profile) => <RoleBadge role={profile.role} /> },
    { id: "status", header: "Estado", hideBelow: "phone", render: (profile) => <span className={`acm-badge ${isActive(profile) ? "success" : "neutral"}`}>{isActive(profile) ? "Activo" : "Desactivado"}</span> },
  ];

  return (
    <WorkbenchListSection
      kicker="Equipo"
      title={tab.title}
      action={(
        <div className="wb-list__actions">
          <button type="button" className="pa-btn secondary" onClick={onOpenStatistics}><Icons.BarChart /> Estadísticas</button>
          <button type="button" className="pa-btn primary" onClick={onCreate}><Icons.Plus /> Crear empleado</button>
        </div>
      )}
      pagination={matching.length > 0 ? pagination : null}
      filters={{
        search,
        onSearchChange: setSearch,
        searchPlaceholder: "Buscar por nombre o correo...",
        searchLabel: "Buscar empleados",
        countIcon: false,
        resultCount: matching.length,
        showClear: filtered,
        onClear: () => { setSearch(""); setRole("all"); },
        categories: tabs.map(({ id, label, icon, matches }) => ({ id, label, icon, count: found.filter(matches).length })),
        activeCategory: tabId,
        onCategoryChange: setTabId,
        categoriesLabel: "Estado laboral",
        countsPending: loading && profiles.length === 0,
        countsFailed: Boolean(error),
      }}
      quickFilters={<DesignerQuickFilter prefix="Rol" heading="Rol en el sistema" icon={Icons.Users} scrollable options={ROLE_FILTERS} value={role} onChange={setRole} viewportBounded />}
    >
      <WorkbenchDataTable
        columns={columns}
        rows={rows}
        getRowLabel={(profile) => `Ver detalles de ${getUserName(profile)}`}
        onOpenRow={onOpen}
        renderActions={(profile) => {
          const name = getUserName(profile);
          const active = isActive(profile);
          return (
            <>
              <button type="button" className="table-action-btn view" onClick={() => onOpen(profile)} title="Ver detalles" aria-label={`Ver detalles de ${name}`}><Icons.Eye /></button>
              <button type="button" className="table-action-btn edit" onClick={() => onEdit(profile)} title="Editar empleado" aria-label={`Editar ${name}`}><Icons.Edit /></button>
              {profile.id !== currentUserId && (
                <button type="button" className={`table-action-btn ${active ? "cancel" : "activate"}`} onClick={() => onToggleActive(profile)} title={active ? "Desactivar empleado" : "Activar empleado"} aria-label={`${active ? "Desactivar" : "Activar"} ${name}`}>
                  {active ? <Icons.UserMinus /> : <Icons.Check />}
                </button>
              )}
            </>
          );
        }}
        loading={loading && profiles.length === 0}
        loadingLabel="Cargando equipo..."
        error={error}
        onRetry={onRetry}
        emptyMessage={filtered ? "Ningún empleado coincide con los filtros." : "No hay empleados en esta lista."}
      />
    </WorkbenchListSection>
  );
}
