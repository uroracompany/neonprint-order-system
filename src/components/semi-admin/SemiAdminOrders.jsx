// Orders screen of a Semi-Administrador: what they have to do, their orders or the ones of everybody, by stage. The page owns the
// orders and runs the actions.
// - created: { id, isNew }, the order they have just made.
// - getContext(order): what presentSemiAdminOrder needs to know. search: the page has it, because it also asks the server.
// - scope: one of SEMI_ADMIN_SCOPES, or OWN_WORK for what they make themselves. drawWork({ orders, filter }): draws that.
import { useDeferredValue, useMemo, useState } from "react";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { getPlainPageOptions } from "../../utils/boardPageOptions";
import { getPageWindow } from "../../utils/pageWindow";
import { getReturnedFiles } from "../../utils/orderStage";
import { OWN_WORK, SEMI_ADMIN_SCOPES, filterSemiAdminOrders, summarizeSemiAdminOrders } from "../../utils/semiAdminOrderFilters";
import { getOwnFiles, getOwnFilesToDo } from "../../utils/semiAdminOrderRules";
import { presentSemiAdminOrder } from "../../utils/semiAdminOrderView";
import NewOrderBadge from "../orders/NewOrderBadge";
import OrderReviewBadge from "../orders/OrderReviewBadge";
import ReturnedFileMark from "../orders/ReturnedFileMark";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import ViewSwitch from "../workbench/orderboard/ViewSwitch";
import Segments from "../workbench/Segments";
import { getOrderColumns } from "./orderColumns";
import SemiAdminCard from "./SemiAdminCard";
import StageCounters from "./StageCounters";
import "./SemiAdmin.css";

export default function SemiAdminOrders({ orders, getContext, userId, myName, loading, error, search, onSearchChange, isSearching, newOrders, created, reviews, scope, onScopeChange, drawWork, onRetry, onAction, busy }) {
  const [stage, setStage] = useState("");
  const appliedSearch = useDeferredValue(search).trim();
  const { page, setPage, viewMode, changeViewMode, changeCardColumns, pageOptions } = useBoardLayout("semi-admin-orders", userId, getPlainPageOptions);
  const columns = useMemo(() => getOrderColumns("Siguiente paso", myName), [myName]);

  const views = useMemo(() => orders.map((order) => presentSemiAdminOrder(order, getContext(order))), [getContext, orders]);
  const summary = useMemo(() => summarizeSemiAdminOrders(views, { scope, actorId: userId }), [scope, userId, views]);
  const matching = useMemo(() => filterSemiAdminOrders(views, { search: appliedSearch, scope, stage, actorId: userId, firstId: created.id }), [appliedSearch, created.id, scope, stage, userId, views]);
  const shown = getPageWindow({ ...pageOptions, page, total: matching.length });
  const visible = matching.slice(shown.offset, shown.offset + shown.limit);
  const isKnown = !loading && !error;

  const change = (setValue, value) => {
    setValue(value);
    setPage(1);
  };
  const show = (nextScope, nextStage) => {
    onSearchChange("");
    setStage(nextStage);
    change(onScopeChange, nextScope);
  };
  const seeAll = scope === "all" && !stage ? [] : [{ label: "Ver todas", onClick: () => show("all", "") }];
  const empty = {
    icon: "check",
    tone: "delivery",
    title: scope === "mine" ? "No tienes nada pendiente aquí" : "No hay órdenes en esta etapa",
    text: scope === "all" ? "Cuando haya una, la verás aquí." : "Mira Todas para ver lo que tienen los demás.",
    actions: seeAll,
  };
  const isWaiting = Boolean(appliedSearch) && isSearching && !matching.length;

  // Only for whoever has something to make.
  const own = useMemo(() => orders.filter((order) => getOwnFiles(order, userId).length), [orders, userId]);
  const isWork = scope === OWN_WORK.value;
  const scopes = [
    ...SEMI_ADMIN_SCOPES.map((option) => ({ ...option, count: isKnown ? summary.scopes[option.value] : undefined })),
    ...(own.length || isWork ? [{ ...OWN_WORK, count: own.reduce((count, order) => count + getOwnFilesToDo(order, userId).length, 0) }] : []),
  ];
  const scopeChoice = <Segments label="Qué órdenes ver" value={appliedSearch && !isWork ? "" : scope} options={scopes} onChange={(value) => show(value, "")} />;
  if (isWork) return drawWork({ orders: own, filter: scopeChoice });

  return (
    <div className="ob-root sa">
      <StageCounters
        stages={isKnown ? summary.stages : null}
        active={appliedSearch ? "" : stage}
        onToggle={(id) => show(scope, !appliedSearch && stage === id ? "" : id)}
      />
      <section className="ob-toolbar" aria-label="Buscar y filtrar">
        <div className="ob-toolbar__row">
          <label className="ob-search">
            <BoardIcon name="search" size={20} />
            <input type="search" aria-label="Buscar órdenes" placeholder="Buscar por cliente, teléfono o número" value={search} onChange={(event) => { onSearchChange(event.target.value); setPage(1); }} />
          </label>
          {scopeChoice}
          <ViewSwitch viewMode={viewMode} onChange={changeViewMode} />
        </div>
      </section>
      <OrderBoard
        views={visible}
        columns={columns}
        viewMode={viewMode}
        loading={loading || isWaiting}
        skeletonCount={pageOptions.pageSize}
        message={error || (isKnown && !matching.length) ? getBoardMessage({ error, search: appliedSearch, empty, onRetry, onClearSearch: () => onSearchChange("") }) : null}
        onAction={onAction}
        busy={busy}
        onCardColumnsChange={changeCardColumns}
        renderCard={(props) => <SemiAdminCard {...props} myName={myName} />}
        getBadge={(order) => (
          <>
            {order.designer_id === userId && getReturnedFiles(order).length > 0 && <ReturnedFileMark />}
            {((created.isNew && order.id === created.id) || newOrders[order.id]) && <NewOrderBadge at={newOrders[order.id]?.assigned_at || order.created_at} />}
            {reviews[order.id] && <OrderReviewBadge />}
          </>
        )}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: shown.offset + 1, to: shown.offset + visible.length, onPageChange: setPage }}
      />
    </div>
  );
}
