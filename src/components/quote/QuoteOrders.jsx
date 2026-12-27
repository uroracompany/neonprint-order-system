// Orders screen of Caja: searches and filters the cashier's orders and shows them on the shared order board. The page owns
// the orders and runs the actions.
import { useDeferredValue, useMemo, useState } from "react";
import { prefetchSecureImage } from "../../hooks/useSecureFileUrl";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { NO_CLIENT_FILTER_VALUE } from "../../utils/clients";
import { PAYMENT_OPTIONS, STATUS_OPTIONS } from "../../utils/constants";
import { ALL_ORDERS, DELIVERY_OPTIONS, PRIORITY_OPTIONS, getOrderClients } from "../../utils/orderListFilters";
import { getPaymentLabel } from "../../utils/orderPresentation";
import { getOrderStage } from "../../utils/orderStage";
import { getPageWindow } from "../../utils/pageWindow";
import {
  QUOTE_FILTER_DEFAULTS,
  QUOTE_STAT_FILTERS,
  filterQuoteOrders,
  getQuoteActiveStat,
  getQuotePageOptions,
  hasQuoteFilters,
  summarizeQuoteOrders,
} from "../../utils/quoteOrderFilters";
import { getSellerId } from "../../utils/quoteOrderRules";
import { presentQuoteOrder } from "../../utils/quoteOrderView";
import NewOrderBadge from "../orders/NewOrderBadge";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import OrderToolbar from "../workbench/orderboard/OrderToolbar";
import StatFilters from "../workbench/orderboard/StatFilters";

const STEP_OPTIONS = [
  ALL_ORDERS,
  { value: "charge", label: "Por cobrar" },
  { value: "authorize", label: "Por autorizar" },
  { value: "partial", label: "Con pago parcial" },
  { value: "paidToday", label: "Pagadas hoy" },
];
const STAGE_OPTIONS = [ALL_ORDERS, ...STATUS_OPTIONS.map((status) => ({ value: status, label: getOrderStage(status).title }))];
const PAYMENT_FILTERS = [{ value: "all", label: "Todos" }, ...PAYMENT_OPTIONS.map((status) => ({ value: status, label: getPaymentLabel(status) }))];
const CREATED_OPTIONS = [
  { value: "all", label: "Siempre" },
  { value: "today", label: "Hoy" },
  { value: "yesterday", label: "Ayer" },
  { value: "3days", label: "Últimos 3 días" },
  { value: "7days", label: "Últimos 7 días" },
  { value: "month", label: "Este mes" },
];
const EVERYONE = { value: "all", label: "Todos" };
const TABLE_COLUMNS = ["client", "stage", "next", "payment", "delivery", "actions"];

// A counter with nothing in it is good news, not a filter that failed.
const SETTLED = {
  charge: { title: "No tienes órdenes por cobrar", text: "Aparecen aquí cuando Diseño te las envía." },
  authorize: { title: "No tienes órdenes por autorizar", text: "Aparecen aquí cuando registras su pago." },
  partial: { title: "Ninguna orden debe el resto", text: "Aquí verás las que solo pagaron una parte." },
  paidToday: { title: "Todavía no hay pagos de hoy", text: "Las órdenes que se paguen hoy aparecen aquí." },
};
const FIRST_ORDER = { title: "Aquí verás tus órdenes de Caja", text: "Llegan cuando Diseño o Ventas te las envía." };

function getSellers(orders, names) {
  const ids = [...new Set(orders.map(getSellerId))];
  return ids.filter((id) => names[id]).map((id) => ({ value: id, label: names[id] })).sort((a, b) => a.label.localeCompare(b.label, "es"));
}

/** `search`: the page has it, because it also asks the server. `answered`: the returns that came back corrected and Caja has not seen, by order. */
export default function QuoteOrders({ orders, userId, loading, error, search, onSearchChange, isSearching, names, paidToday, reviews, newOrders, answered, onRetry, onAction, busy }) {
  const [filters, setFilters] = useState(QUOTE_FILTER_DEFAULTS);
  const appliedSearch = useDeferredValue(search).trim();
  const { page, setPage, viewMode, changeViewMode, changeCardColumns, pageOptions } = useBoardLayout(
    "quote-orders",
    userId,
    (layout) => getQuotePageOptions({ ...layout, search: appliedSearch, filters })
  );

  const summary = useMemo(() => summarizeQuoteOrders(orders, paidToday || undefined), [orders, paidToday]);
  const clients = useMemo(() => getOrderClients(orders), [orders]);
  const sellers = useMemo(() => getSellers(orders, names), [names, orders]);
  const matching = useMemo(
    () => filterQuoteOrders(orders, { search: appliedSearch, filters, names, paidToday: paidToday || undefined }),
    [appliedSearch, filters, names, orders, paidToday]
  );
  const shown = getPageWindow({ ...pageOptions, page, total: matching.length });
  const { offset, limit } = shown;
  // Only the visible page is prepared.
  const views = useMemo(
    () => matching.slice(offset, offset + limit).map((order) => presentQuoteOrder(order, { actorId: userId })),
    [limit, matching, offset, userId]
  );

  // Searching or filtering always starts again from page 1.
  const changeSearch = (value) => {
    onSearchChange(value);
    setPage(1);
  };
  const changeFilters = (patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  };
  const clear = () => {
    changeSearch("");
    changeFilters(QUOTE_FILTER_DEFAULTS);
  };
  const activeStat = appliedSearch ? undefined : getQuoteActiveStat(filters);
  const isLoading = loading || (Boolean(appliedSearch) && isSearching && !matching.length);
  const count = (value) => (loading || error ? "—" : value);

  return (
    <div className="ob-root">
      <StatFilters
        busy={loading}
        active={activeStat}
        onToggle={(id) => {
          changeSearch("");
          changeFilters({ ...QUOTE_FILTER_DEFAULTS, ...(activeStat === id ? {} : QUOTE_STAT_FILTERS[id]) });
        }}
        stats={[
          { id: "charge", label: "Por cobrar", hint: "Falta registrar el pago", value: count(summary.charge), icon: "cash", tone: "quote" },
          { id: "authorize", label: "Por autorizar", hint: "Ya tienen su pago", value: count(summary.authorize), icon: "check", tone: "production" },
          { id: "partial", label: "Con pago parcial", hint: "Falta cobrar el resto", value: count(summary.partial), icon: "clock", tone: "sales" },
          { id: "paidToday", label: "Pagadas hoy", hint: "Pagos registrados hoy", value: count(paidToday ? summary.paidToday : "—"), icon: "receipt", tone: "delivery" },
        ]}
      />
      <OrderToolbar
        search={search}
        onSearchChange={changeSearch}
        searchPlaceholder="Buscar cliente, factura, vendedor o número de orden"
        viewMode={viewMode}
        onViewModeChange={changeViewMode}
        activeCategory={filters.archive}
        onCategoryChange={(archive) => changeFilters({ archive })}
        categories={[
          { id: "all", label: "Todas", count: count(summary.total) },
          { id: "active", label: "Activas", count: count(summary.active) },
          { id: "returned", label: "Devueltas", count: count(summary.returned) },
          { id: "archived", label: "Archivadas", count: count(summary.archived) },
          { id: "cancelled", label: "Canceladas", count: count(summary.cancelled) },
        ]}
        groups={[
          { id: "step", title: "Paso", options: STEP_OPTIONS },
          { id: "status", title: "Etapa", options: STAGE_OPTIONS },
          { id: "payment", title: "Pago", options: PAYMENT_FILTERS },
          { id: "priority", title: "Prioridad", options: PRIORITY_OPTIONS },
          { id: "delivery", title: "Entrega", options: DELIVERY_OPTIONS },
          { id: "created", title: "Creada", options: CREATED_OPTIONS },
          {
            id: "client",
            title: "Cliente",
            searchable: true,
            options: [EVERYONE, { value: NO_CLIENT_FILTER_VALUE, label: "Sin cliente registrado" }, ...clients.map((client) => ({ value: client.id, label: client.name }))],
          },
          { id: "seller", title: "Vendedor", searchable: true, options: [EVERYONE, ...sellers] },
        ].map((group) => ({ ...group, value: filters[group.id], defaultValue: QUOTE_FILTER_DEFAULTS[group.id] }))}
        onFilter={(id, value) => changeFilters({ [id]: value })}
        onClear={clear}
        resultCount={loading || error ? null : matching.length}
      />
      <OrderBoard
        views={views}
        viewMode={viewMode}
        columns={TABLE_COLUMNS}
        loading={isLoading}
        skeletonCount={pageOptions.pageSize}
        message={error || (!isLoading && matching.length === 0) ? getBoardMessage({
          error,
          search: appliedSearch,
          filtered: hasQuoteFilters(filters),
          settled: SETTLED[activeStat],
          empty: FIRST_ORDER,
          onRetry,
          onClear: clear,
          onClearSearch: () => changeSearch(""),
        }) : null}
        onAction={onAction}
        onIntent={(order) => prefetchSecureImage(order.preview_image)}
        busy={busy}
        onCardColumnsChange={changeCardColumns}
        getBadge={(order) => (
          <>
            {newOrders[order.id] && <NewOrderBadge at={newOrders[order.id].assigned_at} />}
            {answered[order.id] && <OrderReviewBadge label="Corregida" />}
            {reviews[order.id] && <OrderReviewBadge />}
          </>
        )}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: offset + 1, to: offset + views.length, onPageChange: setPage }}
      />
    </div>
  );
}
