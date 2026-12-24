import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toUserMessage } from "../../utils/userFacingError";
import { DesignerQuickFilter } from "../orders/DesignerOrderTypeFilter";
import WorkbenchDataTable, { WorkbenchNameCell } from "../workbench/WorkbenchDataTable";
import WorkbenchListSection from "../workbench/WorkbenchListSection";
import { Icons } from "../../utils/icons";
import { adminApiFetch } from "../../utils/adminApi";
import ClientAnalyticsModal from "./ClientAnalyticsModal";
import "./AdminClientsModule.css";

const PAGE_SIZE = 10;
const ROW_MENU = { width: 224, height: 150 };
const DEFAULT_FILTERS = { activity: "all", credit: "all", frequency: "all", sort: "recent_activity_desc" };

const TABS = [
  { id: "all", label: "Todos", title: "Todos los clientes", icon: Icons.Users },
  { id: "with_active", label: "Con órdenes activas", title: "Clientes con órdenes activas", icon: Icons.Orders },
  { id: "without_active", label: "Sin órdenes activas", title: "Clientes sin órdenes activas", icon: Icons.Check },
  { id: "inactive", label: "Inactivos", title: "Clientes con 180 días o más sin pedir", icon: Icons.Clock },
];

const QUICK_FILTERS = [
  { key: "credit", prefix: "Crédito", icon: Icons.Receipt, options: [{ value: "all", label: "Todos" }, { value: "with_credit", label: "Con crédito" }, { value: "without_credit", label: "Sin crédito" }] },
  { key: "frequency", prefix: "Frecuencia", icon: Icons.TrendUp, options: [{ value: "all", label: "Todos" }, { value: "frequent", label: "Frecuentes" }, { value: "not_frequent", label: "No frecuentes" }] },
  { key: "sort", prefix: "Ordenar por", icon: Icons.Clock, options: [{ value: "recent_activity_desc", label: "Actividad reciente" }, { value: "registered_desc", label: "Registro: más reciente" }, { value: "registered_asc", label: "Registro: más antiguo" }, { value: "name_asc", label: "Nombre: A–Z" }, { value: "name_desc", label: "Nombre: Z–A" }] },
];

const numberValue = (value) => Number(value || 0);

const formatDate = (value) => {
  const date = new Date(value || NaN);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-DO", { day: "2-digit", month: "short", year: "numeric" });
};

function ActivityBadges({ client }) {
  const [label, tone] = client.deleted_at ? ["Dado de baja", "neutral"]
    : client.is_inactive ? ["Inactivo", "neutral"]
      : client.active_orders > 0 ? [`${client.active_orders} activa${client.active_orders === 1 ? "" : "s"}`, "success"]
        : ["Sin órdenes activas", "info"];
  return (
    <div className="wb-table__badges">
      <span className={`acm-badge ${tone}`}>{label}</span>
      {client.is_frequent && <span className="acm-badge cyan">Frecuente</span>}
    </div>
  );
}

function CreditBadge({ client }) {
  if (client.active_credit_count > 0) return <span className="acm-badge warning">{client.active_credit_count} pendiente{client.active_credit_count === 1 ? "" : "s"}</span>;
  if (client.credit_history_count > 0) return <span className="acm-badge success">Al día</span>;
  return <span className="acm-badge neutral">Sin crédito</span>;
}

const COLUMNS = [
  { id: "client", header: "Cliente", className: "td-name", render: (client) => <WorkbenchNameCell name={client.name} detail={client.phone || "Sin teléfono"} /> },
  { id: "email", header: "Correo", hideBelow: "laptop", render: (client) => client.email || "Sin correo" },
  { id: "registered", header: "Registro", className: "td-date", hideBelow: "laptop", render: (client) => formatDate(client.created_at) },
  { id: "activity", header: "Actividad", render: (client) => <ActivityBadges client={client} /> },
  { id: "credit", header: "Crédito", hideBelow: "phone", render: (client) => <CreditBadge client={client} /> },
];

// options: [{ label, icon, onSelect }]. The menu is drawn over the page: inside the table its last rows would be cut.
function ClientRowMenu({ name, options }) {
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const open = Boolean(position);

  const toggle = () => {
    if (open) return setPosition(null);
    const { top, bottom, right } = triggerRef.current.getBoundingClientRect();
    const end = Math.max(16, Math.min(window.innerWidth - right, window.innerWidth - ROW_MENU.width - 16));
    const fitsBelow = bottom + ROW_MENU.height < window.innerHeight;
    return setPosition({ right: end, ...(fitsBelow ? { top: bottom + 6 } : { bottom: window.innerHeight - top + 6 }) });
  };

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setPosition(null);
    const closeOutside = ({ target }) => { if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) close(); };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      close();
      triggerRef.current?.focus();
    };
    menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <>
      <button ref={triggerRef} type="button" className="table-action-btn" aria-haspopup="true" aria-expanded={open} title="Más acciones" aria-label={`Más acciones de ${name}`} onClick={toggle}>
        <Icons.ChevronDown aria-hidden="true" />
      </button>
      {open && createPortal(
        <div ref={menuRef} className="acm-row-menu" role="group" aria-label={`Acciones de ${name}`} style={{ ...position, width: ROW_MENU.width }}>
          {options.map(({ label, icon, onSelect }) => (
            <button key={label} type="button" onClick={() => { setPosition(null); onSelect(); }}>{createElement(icon)} {label}</button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

function ClientList({
  supabase,
  refreshKey,
  onAddClient,
  onEditClient,
  onRequestDelete,
  onRestoreClient,
  onOpenAnalytics,
  onCreateOrder,
  onViewOrders,
  onManageCredit,
}) {
  const [search, setSearch] = useState("");
  const [request, setRequest] = useState({ query: "", filters: DEFAULT_FILTERS, page: 1 });
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestIdRef = useRef(0);
  const { query, filters, page } = request;

  // A new search or filter always starts on page one, in the same change, so it costs one request.
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setRequest((current) => (current.query === search.trim() ? current : { ...current, query: search.trim(), page: 1 }));
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const setPage = (nextPage) => setRequest((current) => ({ ...current, page: nextPage }));
  const updateFilter = (key, value) => setRequest((current) => ({ ...current, filters: { ...current.filters, [key]: value }, page: 1 }));
  const resetFilters = () => {
    setSearch("");
    setRequest((current) => ({ query: "", filters: { ...DEFAULT_FILTERS, activity: current.filters.activity }, page: 1 }));
  };

  const loadPage = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setLoading(true);
    setError("");

    const { data, error: rpcError } = await supabase.rpc("admin_list_clients_v2", {
      p_page: page,
      p_page_size: PAGE_SIZE,
      p_search: query || null,
      p_credit_filter: filters.credit,
      p_activity_filter: filters.activity,
      p_frequency_filter: filters.frequency,
      p_registered_from: null,
      p_registered_to: null,
      p_sort: filters.sort,
    });

    if (requestId !== requestIdRef.current) return;
    if (rpcError) {
      setItems([]);
      setTotal(0);
      setError(toUserMessage(rpcError, "No se pudieron cargar los clientes.").message);
      setLoading(false);
      return;
    }

    const rows = Array.isArray(data) ? data.map((row) => ({
      ...row,
      total_orders: numberValue(row.total_orders),
      active_orders: numberValue(row.active_orders),
      completed_orders: numberValue(row.completed_orders),
      cancelled_orders: numberValue(row.cancelled_orders),
      active_credit_count: numberValue(row.active_credit_count),
      credit_history_count: numberValue(row.credit_history_count),
      settled_credit_count: numberValue(row.settled_credit_count),
    })) : [];
    const nextTotal = numberValue(rows[0]?.total_count);
    const maxPage = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));

    if (page > maxPage) {
      setPage(maxPage);
      return;
    }

    setItems(rows);
    setTotal(nextTotal);
    setLoading(false);
  }, [filters, page, query, supabase]);

  useEffect(() => {
    loadPage();
  }, [loadPage, refreshKey]);

  const tab = TABS.find((item) => item.id === filters.activity);
  const filtered = Boolean(search) || QUICK_FILTERS.some(({ key }) => filters[key] !== DEFAULT_FILTERS[key]);

  return (
    <WorkbenchListSection
      kicker="Directorio"
      title={tab.title}
      action={<button type="button" className="pa-btn primary" onClick={onAddClient}><Icons.Plus /> Agregar cliente</button>}
      pagination={!loading && !error && total > 0 ? { currentPage: page, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)), onPageChange: setPage } : null}
      filters={{
        search,
        onSearchChange: setSearch,
        searchPlaceholder: "Buscar por nombre, teléfono, correo o ID...",
        searchLabel: "Buscar clientes",
        countIcon: false,
        resultCount: error ? 0 : total,
        showClear: filtered,
        onClear: resetFilters,
        categories: TABS,
        activeCategory: filters.activity,
        onCategoryChange: (activity) => updateFilter("activity", activity),
        categoriesLabel: "Actividad de los clientes",
      }}
      quickFilters={QUICK_FILTERS.map(({ key, prefix, icon, options }) => (
        <DesignerQuickFilter
          key={key}
          prefix={prefix}
          heading={prefix}
          icon={icon}
          options={options}
          value={filters[key]}
          clearValue={DEFAULT_FILTERS[key]}
          onChange={(value) => updateFilter(key, value)}
          viewportBounded
        />
      ))}
    >
      <WorkbenchDataTable
        columns={COLUMNS}
        rows={items}
        getRowLabel={(client) => `Ver detalles de ${client.name}`}
        onOpenRow={onOpenAnalytics}
        renderActions={(client) => (client.deleted_at ? (
          <button type="button" className="table-action-btn view" onClick={() => onRestoreClient(client)} title="Restaurar cliente" aria-label={`Restaurar ${client.name}`}><Icons.UserCheck /></button>
        ) : (
          <>
            <button type="button" className="table-action-btn view" onClick={() => onOpenAnalytics(client)} title="Ver estadísticas" aria-label={`Ver estadísticas de ${client.name}`}><Icons.Eye /></button>
            <button type="button" className="table-action-btn edit" onClick={() => onEditClient(client)} title="Editar cliente" aria-label={`Editar ${client.name}`}><Icons.Edit /></button>
            <button type="button" className="table-action-btn cancel" onClick={() => onRequestDelete(client)} title="Eliminar cliente" aria-label={`Eliminar ${client.name}`}><Icons.Trash /></button>
            <ClientRowMenu
              name={client.name}
              options={[
                { label: "Nueva orden", icon: Icons.Plus, onSelect: () => onCreateOrder?.(client) },
                { label: "Ver todas las órdenes", icon: Icons.Orders, onSelect: () => onViewOrders?.(client.id) },
                { label: "Gestionar crédito", icon: Icons.Receipt, onSelect: () => onManageCredit?.(client.id) },
              ]}
            />
          </>
        ))}
        loading={loading}
        loadingLabel="Cargando clientes..."
        error={error}
        onRetry={loadPage}
        emptyMessage={filtered ? "Ningún cliente coincide con los filtros." : "No hay clientes en esta lista."}
      />
    </WorkbenchListSection>
  );
}

export default function AdminClientsModule(props) {
  const [selectedClient, setSelectedClient] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const analyticsRequestIdRef = useRef(0);

  const openAnalytics = useCallback(async (client) => {
    if (!client?.id) return;
    const requestId = analyticsRequestIdRef.current + 1;
    analyticsRequestIdRef.current = requestId;
    const placeholder = { client_id: String(client.id), client_name: client.name || "Cliente" };
    setSelectedClient(placeholder);
    setAnalyticsLoading(true);
    setAnalyticsError("");

    try {
      const { response, result } = await adminApiFetch("/api/kpi-data", {
        action: "client_workspace_detail",
        client_id: client.id,
      });
      if (requestId !== analyticsRequestIdRef.current) return;
      if (!response.ok) throw new Error(result?.error || "No se pudieron cargar las estadísticas del cliente.");
      const analytics = result?.client;
      if (!analytics || String(analytics.client_id) !== String(client.id)) {
        throw new Error("La respuesta de estadísticas del cliente está incompleta.");
      }
      setSelectedClient(analytics);
    } catch (error) {
      if (requestId === analyticsRequestIdRef.current) setAnalyticsError(error?.message || "No se pudieron cargar las estadísticas del cliente.");
    } finally {
      if (requestId === analyticsRequestIdRef.current) setAnalyticsLoading(false);
    }
  }, []);

  const closeAnalytics = useCallback(() => {
    analyticsRequestIdRef.current += 1;
    setSelectedClient(null);
    setAnalyticsLoading(false);
    setAnalyticsError("");
  }, []);

  const retryAnalytics = useCallback(() => {
    if (!selectedClient?.client_id) return;
    openAnalytics({ id: selectedClient.client_id, name: selectedClient.client_name });
  }, [openAnalytics, selectedClient]);

  return (
    <>
      <ClientList {...props} onOpenAnalytics={openAnalytics} />
      <ClientAnalyticsModal
        client={selectedClient}
        loading={analyticsLoading}
        error={analyticsError}
        onRetry={retryAnalytics}
        onClose={closeAnalytics}
      />
    </>
  );
}
