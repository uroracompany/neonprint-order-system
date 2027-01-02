// The orders without an invoice of Control de caja, from before them: searches and filters them and shows them on the shared order
// board. The page owns the orders and runs the actions.
import { useDeferredValue, useMemo, useState } from "react";
import { prefetchSecureImage } from "../../hooks/useSecureFileUrl";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { NO_CLIENT_FILTER_VALUE } from "../../utils/clients";
import { STATUS_OPTIONS } from "../../utils/constants";
import { ALL_ORDERS, DELIVERY_OPTIONS, getOrderClients } from "../../utils/orderListFilters";
import { getOrderStage } from "../../utils/orderStage";
import { getPageWindow } from "../../utils/pageWindow";
import { QUOTE_FILTER_DEFAULTS, filterQuoteOrders, getQuotePageOptions, hasQuoteFilters, summarizeQuoteOrders } from "../../utils/quoteOrderFilters";
import { presentQuoteOrder } from "../../utils/quoteOrderView";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import OrderToolbar from "../workbench/orderboard/OrderToolbar";

const STAGE_OPTIONS = [ALL_ORDERS, ...STATUS_OPTIONS.map((status) => ({ value: status, label: getOrderStage(status).title }))];
const TABLE_COLUMNS = ["client", "stage", "next", "payment", "delivery", "actions"];

// A category with nothing in it is good news, not a filter that failed.
const SETTLED = {
  waiting: { title: "Ninguna orden pagada espera", text: "Todas pasaron a Producción." },
  partial: { title: "Ninguna orden debe el resto", text: "Aquí verás las que solo pagaron una parte." },
};
const NO_ORDERS = { title: "No hay órdenes sin factura", text: "Las nuevas llegan con su factura." };

/** `search`: the page has it, because it also asks the server. */
export default function QuoteOrders({ orders, userId, loading, error, search, onSearchChange, isSearching, names, reviews, onRetry, onAction, busy }) {
  const [filters, setFilters] = useState(QUOTE_FILTER_DEFAULTS);
  const appliedSearch = useDeferredValue(search).trim();
  const { page, setPage, viewMode, changeViewMode, changeCardColumns, pageOptions } = useBoardLayout("quote-orders", userId, getQuotePageOptions);

  const summary = useMemo(() => summarizeQuoteOrders(orders), [orders]);
  const clients = useMemo(() => getOrderClients(orders), [orders]);
  const matching = useMemo(() => filterQuoteOrders(orders, { search: appliedSearch, filters, names }), [appliedSearch, filters, names, orders]);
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
  const isLoading = loading || (Boolean(appliedSearch) && isSearching && !matching.length);
  const count = (value) => (loading || error ? "—" : value);

  return (
    <div className="ob-root">
      <OrderToolbar
        search={search}
        onSearchChange={changeSearch}
        searchPlaceholder="Buscar cliente, factura o número de orden"
        viewMode={viewMode}
        onViewModeChange={changeViewMode}
        activeCategory={filters.category}
        onCategoryChange={(category) => changeFilters({ category })}
        categories={[
          { id: "all", label: "Todas", count: count(summary.all) },
          { id: "waiting", label: "Por pasar", count: count(summary.waiting) },
          { id: "partial", label: "Con pago parcial", count: count(summary.partial) },
          { id: "archived", label: "Archivadas", count: count(summary.archived) },
        ]}
        groups={[
          { id: "status", title: "Etapa", options: STAGE_OPTIONS },
          { id: "delivery", title: "Entrega", options: DELIVERY_OPTIONS },
          {
            id: "client",
            title: "Cliente",
            searchable: true,
            options: [{ value: "all", label: "Todos" }, { value: NO_CLIENT_FILTER_VALUE, label: "Sin cliente registrado" }, ...clients.map((client) => ({ value: client.id, label: client.name }))],
          },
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
          settled: appliedSearch ? undefined : SETTLED[filters.category],
          empty: NO_ORDERS,
          onRetry,
          onClear: clear,
          onClearSearch: () => changeSearch(""),
        }) : null}
        onAction={onAction}
        onIntent={(order) => prefetchSecureImage(order.preview_image)}
        busy={busy}
        onCardColumnsChange={changeCardColumns}
        getBadge={(order) => reviews[order.id] && <OrderReviewBadge />}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: offset + 1, to: offset + views.length, onPageChange: setPage }}
      />
    </div>
  );
}
