// The frame of a page that opens over a list to work on one thing: its name, its buttons and what it brings inside. Goes inside
// BoardPage.
// - tags: [{ label, alert, tone }], beside the name; `tone`: the one of a payment, or "express". backLabel: where it goes back to, for screen readers.
// - actions: its buttons at the top, `plain` for the ones in white; menu: the rest. `onAction(action, subject)`; `menuName`: what the menu belongs to.
import { useEffect, useRef } from "react";
import { OrderMenu } from "../orderboard/OrderActions";
import BoardIcon from "../orderboard/BoardIcon";
import "../BoardForm.css";
import "./OrderPage.css";

// A file dropped by mistake outside its place does not take the browser away from the page.
const ignoreDrop = (event) => {
  if (event.defaultPrevented || ![...event.dataTransfer.types].includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "none";
};

export default function WorkPage({ title, tags = [], documentTitle, subject, actions = [], menu = [], menuName, onAction, backLabel, onBack, children }) {
  const titleRef = useRef(null);
  // The keyboard starts at the name and, when the page closes, goes back to where it was in the list.
  useEffect(() => {
    const previous = document.activeElement;
    titleRef.current.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const previous = document.title;
    document.title = documentTitle;
    return () => { document.title = previous; };
  }, [documentTitle]);

  return (
    <article className="ob-root op" onDragOver={ignoreDrop} onDrop={ignoreDrop}>
      <header className="op-top">
        <div className="op-name">
          <h2 ref={titleRef} tabIndex={-1}>{title}</h2>
          {tags.map((tag) => <span key={tag.label} className={`op-tag${tag.alert ? " is-alert" : ""}${tag.tone ? ` is-${tag.tone}` : ""}`}>{tag.label}</span>)}
        </div>
        <div className="op-actions">
          <button type="button" className="op-button" aria-label={backLabel} onClick={onBack}><BoardIcon name="previous" size={17} strokeWidth={2.4} />Regresar</button>
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              className={action.plain ? "op-button" : `ob-quick__button ob-quick__button--${action.icon}`}
              aria-label={action.description}
              disabled={action.disabled}
              title={action.reason || undefined}
              onClick={() => onAction(action, subject)}
            >
              {action.icon && <BoardIcon name={action.icon} size={17} />}{action.label}
            </button>
          ))}
          {menu.length > 0 && <OrderMenu items={menu} order={subject} name={menuName} onAction={onAction} />}
        </div>
      </header>
      {children}
    </article>
  );
}
