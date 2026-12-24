// Orders screen of Sales and Semi-Administrador: turns their summary and filters into the shared order board.
// The page owns the data and runs the actions.
import { useMemo } from "react";
import { ORDER_STATUS, PAYMENT_STATUS } from "../../utils/constants";
import { prefetchSecureImage } from "../../hooks/useSecureFileUrl";
import { getOrderStage } from "../../utils/orderStage";
import { getPageWindow } from "../../utils/pageWindow";
import { presentSellerOrder } from "../../utils/sellerOrderView";
import { SELLER_FILTER_DEFAULTS, getSellerPageOptions, hasSellerFilters } from "../../utils/sellerOrderFilters";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import OrderToolbar from "../workbench/orderboard/OrderToolbar";
import StatFilters from "../workbench/orderboard/StatFilters";

const DATE_OPTIONS = [
  { value: "all", label: "Todas" },
  { value: "today", label: "Hoy" },
  { value: "yesterday", label: "Ayer" },
  { value: "3days", label: "Últimos 3 días" },
  { value: "7days", label: "Últimos 7 días" },
  { value: "thismonth", label: "Este mes" },
  { value: "thisyear", label: "Este año" },
];
const DELIVERY_OPTIONS = [
  { value: "all", label: "Todas" },
  { value: "today", label: "Hoy" },
  { value: "overdue", label: "Atrasadas" },
  { value: "unset", label: "Por definir" },
];
const PAYMENT_OPTIONS = [
  { value: "all", label: "Todos" },
  { value: PAYMENT_STATUS.PENDING, label: "Pendiente" },
  { value: PAYMENT_STATUS.PARTIAL, label: "Parcial" },
  { value: PAYMENT_STATUS.PAID, label: "Pagado" },
  { value: PAYMENT_STATUS.CREDIT, label: "Crédito" },
];
const STAGE_OPTIONS = [
  { value: "all", label: "Todas" },
  ...[
    ORDER_STATUS.PENDING,
    ORDER_STATUS.IN_DESIGN,
    ORDER_STATUS.IN_QUOTE,
    ORDER_STATUS.IN_PRODUCTION,
    ORDER_STATUS.IN_TERMINATION,
    ORDER_STATUS.IN_COMPLETED,
    ORDER_STATUS.IN_DELIVERED,
    ORDER_STATUS.CANCELLED,
  ].map((status) => ({ value: status, label: getOrderStage(status).title })),
];

// What each counter filters; pressing it again goes back to all the orders.
const STAT_FILTERS = {
  pending: { status: ORDER_STATUS.PENDING },
  inDesign: { status: ORDER_STATUS.IN_DESIGN },
  inQuote: { status: ORDER_STATUS.IN_QUOTE },
  returned: { archive: "returned" },
};
const getActiveStat = (filters) => Object.keys(STAT_FILTERS).find((id) => (
  Object.entries({ ...SELLER_FILTER_DEFAULTS, ...STAT_FILTERS[id] }).every(([key, value]) => filters[key] === value)
));

function getMessage({ error, search, filters, onRetry, onCreate, onSearchChange, onClear }) {
  const create = { label: "Crear orden", onClick: onCreate };
  const clear = { label: "Quitar filtros", onClick: onClear };
  if (error) {
    return {
      icon: "offline", tone: "returned", title: "No pudimos cargar tus órdenes",
      text: "Revisa tu conexión a internet y vuelve a intentarlo. Tus órdenes están guardadas.",
      actions: [{ label: "Reintentar", onClick: onRetry }],
    };
  }
  if (search) {
    const filtered = hasSellerFilters(filters);
    return {
      icon: "noResults", tone: "quote", title: `No encontramos «${search}»`,
      text: filtered
        ? "Puede que los filtros la estén ocultando. Quítalos o prueba con otro nombre."
        : "Prueba con otro nombre, con el teléfono o con el número de orden.",
      actions: [filtered ? clear : { label: "Borrar búsqueda", onClick: () => onSearchChange("") }, create],
    };
  }
  if (getActiveStat(filters) === "returned") {
    return {
      icon: "check", tone: "delivery", title: "No tienes órdenes devueltas", text: "Todo lo que enviaste sigue su camino.",
      actions: [{ label: "Ver todas las órdenes", onClick: onClear }],
    };
  }
  if (hasSellerFilters(filters)) {
    return { icon: "noResults", tone: "quote", title: "Ninguna orden cumple estos filtros", text: "Quita uno arriba o empieza de nuevo.", actions: [clear] };
  }
  return {
    icon: "box", tone: "quote", title: "Aquí verás las órdenes que crees", text: "Solo necesitas el cliente, el tipo y la entrega.",
    actions: [{ label: "Crear la primera orden", onClick: onCreate }],
  };
}

export default function SellerOrders({
  orders,
  total,
  page,
  totalPages,
  summary,
  loaded,
  loading,
  error,
  search,
  appliedSearch,
  onSearchChange,
  filters,
  onFiltersChange,
  onClear,
  viewMode,
  onViewModeChange,
  cardColumns,
  onCardColumnsChange,
  onPageChange,
  onRetry,
  onCreate,
  onAction,
  clients,
  reviews,
  actor,
  getOperationalActions,
  busy,
}) {
  const views = useMemo(
    () => orders.map((order) => presentSellerOrder(order, { actor, operationalActions: getOperationalActions(order) })),
    [actor, getOperationalActions, orders]
  );
  const waiting = loading && !loaded;
  const count = (value) => (loaded && !error && summary.complete !== false ? value ?? "—" : "—");
  const pageOptions = getSellerPageOptions({ viewMode, columns: cardColumns, search: appliedSearch, filters });
  const { offset } = getPageWindow({ ...pageOptions, page, total });
  const isEmpty = !loading && orders.length === 0;

  return (
    <div className="ob-root">
      <StatFilters
        busy={waiting}
        active={appliedSearch ? undefined : getActiveStat(filters)}
        onToggle={(id) => {
          const isActive = !appliedSearch && getActiveStat(filters) === id;
          onSearchChange("");
          onFiltersChange({ ...SELLER_FILTER_DEFAULTS, ...(isActive ? {} : STAT_FILTERS[id]) });
        }}
        stats={[
          { id: "pending", label: "Pendientes", hint: "Por enviar a Diseño o Caja", value: count(summary.pending), icon: "box", tone: "sales" },
          { id: "inDesign", label: "En diseño", hint: "En manos de Diseño", value: count(summary.inDesign), icon: "pencil", tone: "design" },
          { id: "inQuote", label: "En caja", hint: "En gestión de Caja", value: count(summary.inQuote), icon: "cash", tone: "quote" },
          { id: "returned", label: "Devueltas", hint: "Requieren corrección", value: count(summary.returned), icon: "back", tone: "returned" },
        ]}
      />
      <OrderToolbar
        search={search}
        onSearchChange={onSearchChange}
        searchPlaceholder="Buscar cliente, teléfono o número de orden"
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        activeCategory={filters.archive}
        onCategoryChange={(archive) => onFiltersChange({ archive })}
        categories={[
          { id: "all", label: "Todas", count: count(summary.total) },
          { id: "active", label: "Activas", count: count(summary.unarchived) },
          { id: "returned", label: "Devueltas", count: count(summary.returned) },
          { id: "archived", label: "Archivadas", count: count(summary.total == null ? null : summary.total - summary.unarchived) },
        ]}
        groups={[
          { id: "status", title: "Etapa", options: STAGE_OPTIONS },
          { id: "payment", title: "Pago", options: PAYMENT_OPTIONS },
          { id: "delivery", title: "Entrega", options: DELIVERY_OPTIONS },
          { id: "date", title: "Creada", options: DATE_OPTIONS },
          {
            id: "client",
            title: "Cliente",
            searchable: true,
            options: [{ value: "all", label: "Todos" }, ...clients.map((client) => ({ value: client.id, label: client.name }))],
          },
        ].map((group) => ({ ...group, value: filters[group.id], defaultValue: SELLER_FILTER_DEFAULTS[group.id] }))}
        onFilter={(id, value) => onFiltersChange({ [id]: value })}
        onClear={onClear}
        resultCount={loading || error ? null : total}
      />
      <OrderBoard
        views={views}
        viewMode={viewMode}
        loading={loading}
        skeletonCount={pageOptions.pageSize}
        message={error || isEmpty ? getMessage({ error, search: appliedSearch, filters, onRetry, onCreate, onSearchChange, onClear }) : null}
        onCreate={pageOptions.showCreate && page === 1 ? onCreate : undefined}
        onAction={onAction}
        onIntent={(order) => prefetchSecureImage(order.preview_image)}
        busy={busy}
        onCardColumnsChange={onCardColumnsChange}
        getBadge={(order) => (reviews[order.id] ? <OrderReviewBadge review={reviews[order.id]} /> : null)}
        pagination={{ page, totalPages, total, from: offset + 1, to: offset + orders.length, onPageChange }}
      />
    </div>
  );
}
