// Órdenes: the ones of everybody, by stage and by what they need. The page owns the orders and runs the actions.
// - views: presentAdminOrder of each one, or null while they load. list: { scope, stage, search }, kept by the page, so that Inicio
//   and the search of the header can choose what is seen.
import { useMemo } from "react";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { ALL_ORDERS, ADMIN_SCOPES, filterAdminOrders, summarizeAdminOrders } from "../../utils/adminOrderFilters";
import { RECENT_DAYS } from "../../utils/recentOrders";
import { getPlainPageOptions } from "../../utils/boardPageOptions";
import { getPageWindow } from "../../utils/pageWindow";
import SemiAdminCard from "../semi-admin/SemiAdminCard";
import StageCounters from "../semi-admin/StageCounters";
import Segments from "../workbench/Segments";
import { getBoardMessage } from "../workbench/orderboard/boardMessages";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import "./Admin.css";

// This list only has cards.
const getCardOptions = (layout) => getPlainPageOptions({ ...layout, viewMode: "cards" });

export default function AdminOrders({ views, error, list, onListChange, isSearching, userId, onRetry, onAction }) {
  const { scope, stage, search } = list;
  const { page, setPage, changeCardColumns, pageOptions } = useBoardLayout("admin-orders", userId, getCardOptions);
  const summary = useMemo(() => views && summarizeAdminOrders(views, scope), [scope, views]);
  const matching = useMemo(() => (views ? filterAdminOrders(views, list) : []), [list, views]);
  const shown = getPageWindow({ ...pageOptions, page, total: matching.length });
  const visible = matching.slice(shown.offset, shown.offset + shown.limit);
  const isLoading = (!views && !error) || (Boolean(search) && isSearching && !matching.length);

  const show = (next) => {
    onListChange({ scope, stage: "", search: "", ...next });
    setPage(1);
  };
  const toggleStage = (id) => {
    if (!search && stage === id) show({});
    // "En curso" leaves the delivered ones out.
    else show({ stage: id, scope: id === "done" && scope === "run" ? "all" : scope });
  };
  const isAll = scope === "all" && !stage;
  const empty = scope === "mine" ? {
    icon: "check",
    tone: "delivery",
    title: "No llevas ninguna orden ahora",
    text: "Cuando crees una y elijas «Yo», la verás aquí.",
    actions: [],
  } : {
    icon: "check",
    tone: "delivery",
    title: "No hay órdenes aquí",
    text: isAll ? "Cuando haya una, la verás aquí." : "Prueba con otra etapa o mira Todas.",
    actions: isAll ? [] : [{ label: "Ver todas", onClick: () => show(ALL_ORDERS) }],
  };

  return (
    <div className="ob-root">
      <StageCounters stages={summary?.stages || null} active={search ? "" : stage} doneNote={`Últimos ${RECENT_DAYS} días`} onToggle={toggleStage} />
      <div className="ad-bar">
        <Segments
          label="Qué órdenes ver"
          value={search ? "" : scope}
          options={ADMIN_SCOPES.map((option) => ({ ...option, count: summary?.scopes[option.value] }))}
          onChange={(value) => show({ scope: value })}
        />
        {search && <p>Las que tienen «{search}». <button type="button" className="op-link" onClick={() => show({})}>Quitar la búsqueda</button></p>}
      </div>
      <OrderBoard
        views={visible}
        viewMode="cards"
        loading={isLoading}
        skeletonCount={pageOptions.pageSize}
        message={error || (!isLoading && !matching.length) ? getBoardMessage({ error, search, empty, onRetry, onClearSearch: () => show({}) }) : null}
        onAction={onAction}
        onCardColumnsChange={changeCardColumns}
        renderCard={(props) => <SemiAdminCard {...props} />}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: shown.offset + 1, to: shown.offset + visible.length, onPageChange: setPage }}
      />
    </div>
  );
}
