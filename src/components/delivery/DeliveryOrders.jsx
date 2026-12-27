// Orders screen of Entrega: what can be handed over now, what is waiting and what is already gone, on the shared order board.
// The page owns the orders and runs the actions.
import { useDeferredValue, useMemo, useState } from "react";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { getPlainPageOptions } from "../../utils/boardPageOptions";
import { filterDeliveryOrders, summarizeDeliveryOrders } from "../../utils/deliveryOrderFilters";
import { DELIVERY_STEP, getDeliveryStep, presentDeliveryOrder } from "../../utils/deliveryOrderView";
import { getPageWindow } from "../../utils/pageWindow";
import NewOrderBadge from "../orders/NewOrderBadge";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import OrderToolbar from "../workbench/orderboard/OrderToolbar";
import StatFilters from "../workbench/orderboard/StatFilters";
import DeliveryCard from "./DeliveryCard";

const TABLE_COLUMNS = ["client", "stage", "next", "payment", "delivery", "actions"];

const EMPTY = {
  ready: { icon: "check", tone: "delivery", title: "No queda nada por entregar", text: "Cuando Producción termine una orden, entra aquí en verde." },
  unpaid: { icon: "cash", tone: "quote", title: "Ninguna espera el pago", text: "Todo lo que está aquí ya se puede entregar." },
  fix: { icon: "back", tone: "production", title: "Producción no debe nada", text: "Aquí ves lo que devolviste, hasta que vuelva corregido." },
  done: { icon: "box", tone: "delivery", title: "Todavía no hay entregas hoy", text: "Las que entregues, y las que entregue otra persona, quedan aquí." },
};
const NO_DELIVERIES = { ...EMPTY.done, title: "No hay entregas aquí" };

// Only what is still here can be new; what somebody else handed over has its own dark card.
const isWaiting = (order) => [DELIVERY_STEP.READY, DELIVERY_STEP.UNPAID].includes(getDeliveryStep(order));

/** `search`: the page has it, because it also asks the server. `corrections`: what is still in Producción, `corrected`: what came back and was not opened yet, and `debts`: what is owed, all by order. */
export default function DeliveryOrders({ orders, userId, loading, error, search, onSearchChange, isSearching, corrections, corrected, debts, newOrders, reviews, onRetry, onAction, busy }) {
  const [group, setGroup] = useState("ready");
  const [period, setPeriod] = useState("today");
  const appliedSearch = useDeferredValue(search).trim();
  const { page, setPage, viewMode, changeViewMode, changeCardColumns, pageOptions } = useBoardLayout("delivery-orders", userId, getPlainPageOptions);

  const summary = useMemo(() => summarizeDeliveryOrders(orders), [orders]);
  const matching = useMemo(() => filterDeliveryOrders(orders, { search: appliedSearch, group, period }), [appliedSearch, group, orders, period]);
  const shown = getPageWindow({ ...pageOptions, page, total: matching.length });
  const { offset, limit } = shown;
  // Only the visible page is prepared.
  const views = useMemo(
    () => matching.slice(offset, offset + limit).map((order) => presentDeliveryOrder(order, { correction: corrections[order.id], debt: debts[order.id] })),
    [corrections, debts, limit, matching, offset]
  );
  const thumbnails = useProductionThumbnails(useMemo(() => views.map((view) => view.files[0]?.file.order_file_id).filter(Boolean), [views]));

  const change = (setValue) => (value) => {
    setValue(value);
    setPage(1);
  };
  const isLoading = loading || (Boolean(appliedSearch) && isSearching && !matching.length);
  const count = (value) => (loading || error ? "—" : value);
  const isDone = group === "done" && !appliedSearch;

  return (
    <div className="ob-root">
      <StatFilters
        busy={loading}
        active={appliedSearch ? undefined : group}
        onToggle={(id) => {
          change(onSearchChange)("");
          setGroup(id);
          setPeriod("today");
        }}
        stats={[
          { id: "ready", label: "Para entregar", hint: "Terminadas y pagadas", value: count(summary.ready), icon: "box", tone: "delivery" },
          { id: "unpaid", label: "Falta el pago", hint: "No se pueden entregar", value: count(summary.unpaid), icon: "cash", tone: "returned" },
          { id: "fix", label: "En corrección", hint: "Las devolviste a Producción", value: count(summary.fix), icon: "back", tone: "production" },
          { id: "done", label: "Entregadas hoy", hint: "Tuyas y de los demás", value: count(summary.done), icon: "check", tone: "info" },
        ]}
      />
      <OrderToolbar
        search={search}
        onSearchChange={change(onSearchChange)}
        searchPlaceholder="Buscar por cliente, teléfono o número de orden"
        viewMode={viewMode}
        onViewModeChange={changeViewMode}
        activeCategory={period}
        onCategoryChange={change(setPeriod)}
        categories={isDone ? [
          { id: "today", label: "Hoy", count: count(summary.done) },
          { id: "week", label: "Últimos 7 días", count: count(summary.week) },
          { id: "all", label: "Todas", count: count(summary.all) },
        ] : []}
      />
      <div className="dl-cards">
        <OrderBoard
          views={views}
          viewMode={viewMode}
          columns={TABLE_COLUMNS}
          loading={isLoading}
          skeletonCount={pageOptions.pageSize}
          message={error || (!isLoading && matching.length === 0) ? getBoardMessage({
            error,
            search: appliedSearch,
            empty: group === "done" && period !== "today" ? NO_DELIVERIES : EMPTY[group],
            onRetry,
            onClearSearch: () => change(onSearchChange)(""),
          }) : null}
          onAction={onAction}
          busy={busy}
          onCardColumnsChange={changeCardColumns}
          renderCard={(props) => <DeliveryCard {...props} thumbnails={thumbnails} />}
          getBadge={(order) => (
            <>
              {isWaiting(order) && (corrected[order.id] || newOrders[order.id]) && <NewOrderBadge at={corrected[order.id]?.returned_at || newOrders[order.id].assigned_at} />}
              {corrected[order.id] && <OrderReviewBadge label="Corregida" />}
              {reviews[order.id] && <OrderReviewBadge />}
            </>
          )}
          pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: offset + 1, to: offset + views.length, onPageChange: setPage }}
        />
      </div>
    </div>
  );
}
