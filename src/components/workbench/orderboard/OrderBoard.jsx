// The list itself, as cards or as a table, with its loading, empty and error states and its pages.
// - views: orders already prepared by the module's presenter; `onAction(action, order)` runs their buttons.
// - onIntent(order): the pointer rests on an order, or the keyboard reaches it; the module can prepare its detail.
// - message: props of BoardMessage; it replaces the list when there is nothing to show.
// - pagination: props of BoardPagination.
// - createHint: what "create order" says under its title, when it is not what Ventas says.
// - renderCard(props), columns, items: how each one is drawn and what they are called, when the list is not of orders.
// - onCardColumnsChange(count): how many cards fit side by side, first measured before the board is painted.
import { Fragment, useEffect, useRef } from "react";
import { useGridColumns } from "../../../hooks/useGridColumns";
import { useItemIntent } from "../../../hooks/useItemIntent";
import { useSlideOnArrival } from "../../../hooks/useSlideOnArrival";
import BoardMessage from "./BoardMessage";
import BoardPagination from "./BoardPagination";
import CreateOrder from "./CreateOrder";
import OrderCard from "./OrderCard";
import OrderTable from "./OrderTable";
import "./OrderBoard.css";

const renderOrder = (props) => <OrderCard {...props} />;

export default function OrderBoard({ views, viewMode, columns, loading = false, skeletonCount = 10, message = null, onCreate, createHint, onAction, onIntent, getBadge, busy = false, pagination, onCardColumnsChange, renderCard = renderOrder, items = "órdenes" }) {
  const rootRef = useRef(null);
  const rulerRef = useRef(null);
  const shownPageRef = useRef(pagination.page);
  useGridColumns(rulerRef, onCardColumnsChange);
  useSlideOnArrival(rootRef, loading ? "" : views.map(({ id }) => id).join(" "), `${viewMode}-${pagination.page}`);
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

  const pages = !loading && !message ? <BoardPagination items={items} {...pagination} /> : null;
  let content;
  if (!loading && message) {
    content = <BoardMessage {...message} />;
  } else if (viewMode === "table") {
    content = (
      <OrderTable
        label={`Tabla de ${items}`}
        views={loading ? [] : views}
        columns={columns}
        onAction={onAction}
        getBadge={getBadge}
        busy={busy}
        firstRow={!loading && onCreate ? <CreateOrder variant="row" onCreate={onCreate} hint={createHint} /> : null}
        skeletonRows={loading ? skeletonCount : 0}
        footer={pages}
      />
    );
  } else {
    content = (
      <>
        <section className="ob-cards" aria-label={`Cartas de ${items}`} aria-busy={loading}>
          {onCreate && !loading && <CreateOrder onCreate={onCreate} hint={createHint} />}
          {loading
            ? Array.from({ length: skeletonCount }, (_, index) => (
              <div key={index} className="ob-card ob-card--skeleton" aria-hidden="true">
                <span className="ob-skeleton" /><span className="ob-skeleton" /><span className="ob-skeleton" /><span className="ob-skeleton" /><span className="ob-skeleton" />
              </div>
            ))
            : views.map((view) => <Fragment key={view.id}>{renderCard({ view, onAction, badge: getBadge?.(view.order), busy })}</Fragment>)}
        </section>
        {pages}
      </>
    );
  }

  return (
    <div className="ob-board" ref={rootRef} {...intentHandlers}>
      <div className="ob-cards ob-cards--ruler" ref={rulerRef} aria-hidden="true" />
      {loading && <span className="ob-sr-only" role="status">Cargando {items}...</span>}
      {content}
    </div>
  );
}
