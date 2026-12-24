// The list itself, as cards or as a table, with its loading, empty and error states and its pages.
// - views: orders already prepared by the module's presenter; `onAction(action, order)` runs their buttons.
// - onIntent(order): the pointer rests on an order, or the keyboard reaches it; the module can prepare its detail.
// - message: { icon, tone, title, text, actions: [{ label, onClick }] } replaces the list when there is nothing to show.
// - pagination: props of BoardPagination.
// - onCardColumnsChange(count): how many cards fit side by side, first measured before the board is painted.
import { useEffect, useRef } from "react";
import { useGridColumns } from "../../../hooks/useGridColumns";
import { useItemIntent } from "../../../hooks/useItemIntent";
import BoardIcon from "./BoardIcon";
import BoardPagination from "./BoardPagination";
import CreateOrder from "./CreateOrder";
import OrderCard from "./OrderCard";
import OrderTable from "./OrderTable";
import "./OrderBoard.css";

function BoardMessage({ icon, tone, title, text, actions }) {
  return (
    <section className="ob-message" role="status">
      <span className="ob-message__icon" data-tone={tone}><BoardIcon name={icon} size={34} strokeWidth={2} /></span>
      <h2>{title}</h2>
      <p>{text}</p>
      <div>
        {actions.map((action, index) => (
          <button key={action.label} type="button" className={index ? "ob-message__secondary" : "ob-primary"} onClick={action.onClick}>{action.label}</button>
        ))}
      </div>
    </section>
  );
}

export default function OrderBoard({ views, viewMode, columns, loading = false, skeletonCount = 10, message = null, onCreate, onAction, onIntent, getBadge, busy = false, pagination, onCardColumnsChange }) {
  const rootRef = useRef(null);
  const rulerRef = useRef(null);
  const shownPageRef = useRef(pagination.page);
  useGridColumns(rulerRef, onCardColumnsChange);
  const intentHandlers = useItemIntent((id) => {
    const view = views.find((item) => item.id === id);
    if (view) onIntent?.(view.order);
  });

  // A new page starts from its first order.
  useEffect(() => {
    if (shownPageRef.current === pagination.page) return;
    shownPageRef.current = pagination.page;
    if (rootRef.current?.getBoundingClientRect().top < 0) rootRef.current.scrollIntoView({ block: "start" });
  }, [pagination.page]);

  const pages = !loading && !message ? <BoardPagination {...pagination} /> : null;
  let content;
  if (!loading && message) {
    content = <BoardMessage {...message} />;
  } else if (viewMode === "table") {
    content = (
      <OrderTable
        views={loading ? [] : views}
        columns={columns}
        onAction={onAction}
        getBadge={getBadge}
        busy={busy}
        firstRow={!loading && onCreate ? <CreateOrder variant="row" onCreate={onCreate} /> : null}
        skeletonRows={loading ? skeletonCount : 0}
        footer={pages}
      />
    );
  } else {
    content = (
      <>
        <section className="ob-cards" aria-label="Órdenes en cartas" aria-busy={loading}>
          {onCreate && !loading && <CreateOrder onCreate={onCreate} />}
          {loading
            ? Array.from({ length: skeletonCount }, (_, index) => (
              <div key={index} className="ob-card ob-card--skeleton" aria-hidden="true">
                <span className="ob-skeleton" /><span className="ob-skeleton" /><span className="ob-skeleton" /><span className="ob-skeleton" /><span className="ob-skeleton" />
              </div>
            ))
            : views.map((view) => <OrderCard key={view.id} view={view} onAction={onAction} badge={getBadge?.(view.order)} busy={busy} />)}
        </section>
        {pages}
      </>
    );
  }

  return (
    <div className="ob-board" ref={rootRef} {...intentHandlers}>
      <div className="ob-cards ob-cards--ruler" ref={rulerRef} aria-hidden="true" />
      {loading && <span className="ob-sr-only" role="status">Cargando órdenes...</span>}
      {content}
    </div>
  );
}
