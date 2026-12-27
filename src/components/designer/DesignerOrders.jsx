// Orders screen of Diseño: searches and filters the designer's orders and shows them on the shared order board. The page
// owns the orders and runs the actions.
import { useDeferredValue, useMemo, useState } from "react";
import { ORDER_STATUS } from "../../utils/constants";
import {
  DESIGNER_FILTER_DEFAULTS,
  DESIGNER_STAGES,
  DESIGNER_STAT_FILTERS,
  filterDesignerOrders,
  getDesignerActiveStat,
  getDesignerPageOptions,
  hasDesignerFilters,
  summarizeDesignerOrders,
} from "../../utils/designerOrderFilters";
import { presentDesignerOrder } from "../../utils/designerOrderView";
import { ALL_ORDERS, DELIVERY_OPTIONS, PRIORITY_OPTIONS, getOrderClients } from "../../utils/orderListFilters";
import { getOrderStage, getReturnedFiles } from "../../utils/orderStage";
import { getPageWindow } from "../../utils/pageWindow";
import { prefetchSecureImage } from "../../hooks/useSecureFileUrl";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import ExpressTag from "../express/ExpressTag";
import NewOrderBadge from "../orders/NewOrderBadge";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import ReturnedFileMark from "../orders/ReturnedFileMark";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import OrderToolbar from "../workbench/orderboard/OrderToolbar";
import StatFilters from "../workbench/orderboard/StatFilters";

const STAGE_OPTIONS = [
  ALL_ORDERS,
  { value: DESIGNER_STAGES.DESIGN, label: "En diseño" },
  { value: DESIGNER_STAGES.QUOTE, label: "En caja" },
  { value: DESIGNER_STAGES.TO_PRODUCE, label: "Por producir" },
  ...[
    ORDER_STATUS.IN_PRODUCTION,
    ORDER_STATUS.IN_TERMINATION,
    ORDER_STATUS.IN_COMPLETED,
    ORDER_STATUS.IN_DELIVERED,
    ORDER_STATUS.CANCELLED,
  ].map((status) => ({ value: status, label: getOrderStage(status).title })),
];
const WORK_OPTIONS = [ALL_ORDERS, { value: "incomplete", label: "Por completar" }, { value: "ready", label: "Listas para Caja" }];
const NONE = {};
const TABLE_COLUMNS = ["client", "stage", "next", "files", "delivery", "actions"];

// A counter with nothing in it is good news, not a filter that failed.
const SETTLED = {
  design: { title: "No tienes órdenes por diseñar", text: "Las nuevas aparecen aquí cuando Ventas te las envía." },
  quote: { title: "Ninguna orden espera a Caja", text: "Aquí verás las que envíes mientras Caja las cobra." },
  toProduce: { title: "No tienes órdenes por producir", text: "Aparecen aquí cuando Caja autoriza Producción." },
  returned: { title: "No tienes órdenes devueltas", text: "Todo lo que enviaste sigue su camino." },
};
const FIRST_ORDER = { title: "Aquí verás tus órdenes de Diseño", text: "Llegan cuando Ventas te las envía o cuando creas una." };

/** `search`: the page has it, because it also asks the server. `invoices`: useOrderInvoices. `uploads`: the ones of useExpressOrders. */
export default function DesignerOrders({ orders, invoices, uploads = NONE, userId, loading, error, search, onSearchChange, isSearching, reviews, newOrders, edited, onRetry, onCreate, onAction, busy }) {
  const { byOrder: invoiceByOrder, enabled: invoicesOn } = invoices;
  const [filters, setFilters] = useState(DESIGNER_FILTER_DEFAULTS);
  const appliedSearch = useDeferredValue(search).trim();
  const { page, setPage, viewMode, changeViewMode, changeCardColumns, pageOptions } = useBoardLayout(
    "designer-orders",
    userId,
    (layout) => getDesignerPageOptions({ ...layout, search: appliedSearch, filters })
  );

  const summary = useMemo(() => summarizeDesignerOrders(orders), [orders]);
  const clients = useMemo(() => getOrderClients(orders), [orders]);
  const matching = useMemo(() => filterDesignerOrders(orders, { search: appliedSearch, filters }), [appliedSearch, filters, orders]);
  const shown = getPageWindow({ ...pageOptions, page, total: matching.length });
  const { offset, limit } = shown;
  // Only the visible page is prepared.
  const views = useMemo(
    () => matching.slice(offset, offset + limit).map((order) => presentDesignerOrder(order, { actorId: userId, invoice: invoiceByOrder[order.id], invoicesOn, fileUpload: uploads[order.id] })),
    [invoiceByOrder, invoicesOn, limit, matching, offset, uploads, userId]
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
    changeFilters(DESIGNER_FILTER_DEFAULTS);
  };
  const activeStat = appliedSearch ? undefined : getDesignerActiveStat(filters);
  const isLoading = loading || (Boolean(appliedSearch) && isSearching && !matching.length);
  const count = (value) => (loading || error ? "—" : value);

  return (
    <div className="ob-root">
      <StatFilters
        busy={loading}
        active={activeStat}
        onToggle={(id) => {
          changeSearch("");
          changeFilters({ ...DESIGNER_FILTER_DEFAULTS, ...(activeStat === id ? {} : DESIGNER_STAT_FILTERS[id]) });
        }}
        stats={[
          { id: "design", label: "En diseño", hint: "En tus manos", value: count(summary.design), icon: "pencil", tone: "design" },
          { id: "quote", label: "En caja", hint: "Esperan a Caja", value: count(summary.quote), icon: "cash", tone: "quote" },
          { id: "toProduce", label: "Por producir", hint: "Ya puedes enviarlas", value: count(summary.toProduce), icon: "box", tone: "production" },
          { id: "returned", label: "Devueltas", hint: "Requieren corrección", value: count(summary.returned), icon: "back", tone: "returned" },
        ]}
      />
      <OrderToolbar
        search={search}
        onSearchChange={changeSearch}
        searchPlaceholder="Buscar cliente, teléfono o número de orden"
        viewMode={viewMode}
        onViewModeChange={changeViewMode}
        activeCategory={filters.archive}
        onCategoryChange={(archive) => changeFilters({ archive })}
        categories={[
          { id: "all", label: "Todas", count: count(summary.total) },
          { id: "active", label: "Activas", count: count(summary.active) },
          { id: "returned", label: "Devueltas", count: count(summary.returned) },
          { id: "archived", label: "Archivadas", count: count(summary.archived) },
        ]}
        groups={[
          { id: "stage", title: "Etapa", options: STAGE_OPTIONS },
          { id: "work", title: "Trabajo", options: WORK_OPTIONS },
          { id: "priority", title: "Prioridad", options: PRIORITY_OPTIONS },
          { id: "delivery", title: "Entrega", options: DELIVERY_OPTIONS },
          {
            id: "client",
            title: "Cliente",
            searchable: true,
            options: [{ value: "all", label: "Todos" }, ...clients.map((client) => ({ value: client.id, label: client.name }))],
          },
        ].map((group) => ({ ...group, value: filters[group.id], defaultValue: DESIGNER_FILTER_DEFAULTS[group.id] }))}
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
          filtered: hasDesignerFilters(filters),
          settled: SETTLED[activeStat],
          empty: FIRST_ORDER,
          onRetry,
          onCreate,
          onClear: clear,
          onClearSearch: () => changeSearch(""),
        }) : null}
        onCreate={pageOptions.showCreate && shown.page === 1 ? onCreate : undefined}
        createHint="Elige el cliente y prepara el trabajo."
        onAction={onAction}
        onIntent={(order) => prefetchSecureImage(order.preview_image)}
        busy={busy}
        onCardColumnsChange={changeCardColumns}
        getBadge={(order) => (
          <>
            {getReturnedFiles(order).length > 0 && <ReturnedFileMark />}
            {newOrders[order.id] && <NewOrderBadge at={newOrders[order.id].assigned_at} />}
            {reviews[order.id]
              ? <OrderReviewBadge />
              : edited[order.id] && <OrderReviewBadge label="Editada" />}
            {order.express && <>{" "}<ExpressTag /></>}
          </>
        )}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: offset + 1, to: offset + views.length, onPageChange: setPage }}
      />
    </div>
  );
}
