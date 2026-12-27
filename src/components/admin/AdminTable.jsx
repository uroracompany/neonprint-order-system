// A list of Administración as a table, with its pages and what it says when there is nothing.
// - views: [{ id, client, order }], where `order` is what `onAction` gets. items: what they are called. screen: its name, to remember its page.
// - empty: { title, text, actions }. columns: AdminColumns.jsx.
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { getPlainPageOptions } from "../../utils/boardPageOptions";
import { getPageWindow } from "../../utils/pageWindow";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import "./AdminTable.css";

// This list is only a table.
const getTableOptions = (layout) => getPlainPageOptions({ ...layout, viewMode: "table" });
const ignore = () => {};

export default function AdminTable({ items, columns, views, screen, userId, loading, failed = false, empty, onRetry, onAction }) {
  const { page, setPage, pageOptions } = useBoardLayout(screen, userId, getTableOptions);
  const shown = getPageWindow({ ...pageOptions, page, total: views.length });
  const visible = views.slice(shown.offset, shown.offset + shown.limit);
  let message = null;
  if (failed) message = { icon: "offline", tone: "returned", title: "No pudimos cargar esta lista", text: "Revisa tu conexión a internet y vuelve a intentarlo.", actions: [{ label: "Reintentar", onClick: onRetry }] };
  else if (!loading && !views.length) message = { icon: "check", tone: "delivery", actions: [], ...empty };
  return (
    <div className="ad-table">
      <OrderBoard
        items={items}
        columns={columns}
        views={visible}
        viewMode="table"
        loading={loading}
        skeletonCount={pageOptions.pageSize}
        message={message}
        onAction={onAction}
        onCardColumnsChange={ignore}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: views.length, from: shown.offset + 1, to: shown.offset + visible.length, onPageChange: setPage }}
      />
    </div>
  );
}
