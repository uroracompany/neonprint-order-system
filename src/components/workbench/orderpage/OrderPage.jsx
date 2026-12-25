// The page of one order, for any section: where it is, its work on the left, and on the right the one dark card that says
// what it needs now. Goes inside BoardPage. The steps are blue, the buttons have the same colours
// as in the lists and the work is on yellow; the rest is white, with red only for what is wrong. The section brings its words and its actions:
// - view: the order prepared by its presenter. actions: its buttons at the top; menu: the rest. `onAction(action, order)`.
// - summary: OrderSummary. notice: over the columns. side: the cards under the summary. history: the last card.
import { useEffect, useRef } from "react";
import { OrderMenu } from "../orderboard/OrderActions";
import BoardIcon from "../orderboard/BoardIcon";
import OrderSteps from "./OrderSteps";
import "../BoardForm.css";
import "./OrderPage.css";

// A file dropped by mistake outside its place does not take the browser away from the page.
const ignoreDrop = (event) => {
  if (event.defaultPrevented || ![...event.dataTransfer.types].includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "none";
};

export default function OrderPage({ view, returned = view.returned, actions = [], menu = [], onAction, onBack, notice, summary, side, history, children }) {
  const { order, code, client } = view;
  const titleRef = useRef(null);
  // The keyboard starts at the order and, when it closes, goes back to where it was in the list.
  useEffect(() => {
    const previous = document.activeElement;
    titleRef.current.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const previous = document.title;
    document.title = `${client} · ${code}`;
    return () => { document.title = previous; };
  }, [client, code]);

  return (
    <article className="ob-root op" onDragOver={ignoreDrop} onDrop={ignoreDrop}>
      <header className="op-top">
        <div className="op-name">
          <h2 ref={titleRef} tabIndex={-1}>{client}</h2>
          <span className="op-tag">Orden {code}</span>
          {view.urgent && <span className="op-tag is-alert">911 · Urgente</span>}
          {returned && <span className="op-tag is-alert">Devuelta</span>}
        </div>
        <div className="op-actions">
          <button type="button" className="op-button" aria-label="Regresar a las órdenes" onClick={onBack}><BoardIcon name="previous" size={17} strokeWidth={2.4} />Regresar</button>
          {actions.map((action) => (
            <button key={action.key} type="button" className={`ob-quick__button ob-quick__button--${action.icon}`} aria-label={action.description} onClick={() => onAction(action, order)}>
              <BoardIcon name={action.icon} size={17} />{action.label}
            </button>
          ))}
          {menu.length > 0 && <OrderMenu items={menu} order={order} code={code} onAction={onAction} />}
        </div>
      </header>
      <OrderSteps order={order} />
      {notice}
      <div className="op-grid">
        <div className="op-work">{children}</div>
        <aside className="op-side">{summary}{side}</aside>
        {history}
      </div>
    </article>
  );
}
