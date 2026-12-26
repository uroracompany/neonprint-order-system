// Buttons of one order: the main step, the two quick actions and the "more" menu. An action is
// { key, label, icon, disabled, reason }, and `quiet` when it is not the step of whoever looks; `onAction(action, order)` runs it. `name`: what the actions belong to, for screen
// readers.
import { useEffect, useId, useRef, useState } from "react";
import BoardIcon from "./BoardIcon";
import "./OrderBoard.css";

export function PrimaryAction({ action, order, onAction, busy = false }) {
  return (
    <button
      type="button"
      className={`ob-primary${action.quiet ? " is-quiet" : ""}`}
      disabled={busy || action.disabled}
      title={action.reason || undefined}
      onClick={() => onAction(action, order)}
    >
      {action.label}
    </button>
  );
}

export function QuickActions({ actions, order, code, name = `la orden ${code}`, onAction }) {
  return (
    <span className="ob-quick" role="group" aria-label={`Acciones rápidas de ${name}`}>
      {actions.map((action) => {
        const props = {
          className: `ob-quick__button ob-quick__button--${action.icon}`,
          "aria-label": `${action.description}, ${name.replace(/^la /, "")}${action.reason ? `. ${action.reason}` : ""}`,
        };
        const content = <><BoardIcon name={action.icon} />{action.label}</>;
        return action.href ? (
          <a key={action.key} {...props} href={action.href} target="_blank" rel="noopener noreferrer">{content}</a>
        ) : (
          <button
            key={action.key}
            {...props}
            type="button"
            disabled={action.disabled}
            data-reason={action.reason || undefined}
            onClick={() => onAction(action, order)}
          >
            {content}
          </button>
        );
      })}
    </span>
  );
}

const MENU_GAP = 8;

// `quick` actions are repeated here for the widths where their buttons do not fit (the CSS shows them only then).
export function OrderMenu({ items, quick = [], order, code, name = `la orden ${code}`, onAction, onOpenChange }) {
  const [open, setOpen] = useState(false);
  const [opensUp, setOpensUp] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  const change = (next) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  const close = () => {
    change(false);
    buttonRef.current?.focus();
  };
  const visibleItems = () => [...(menuRef.current?.querySelectorAll("[role=menuitem]") || [])]
    .filter((item) => window.getComputedStyle(item).display !== "none");

  useEffect(() => {
    if (!open) return undefined;
    const button = buttonRef.current.getBoundingClientRect();
    const height = menuRef.current.offsetHeight + MENU_GAP;
    setOpensUp(window.innerHeight - button.bottom < height && button.top > height);
    visibleItems()[0]?.focus({ preventScroll: true });
    const onPointerDown = (event) => {
      if (rootRef.current?.contains(event.target)) return;
      setOpen(false);
      onOpenChange?.(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [onOpenChange, open]);

  const onKeyDown = (event) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "Tab") {
      change(false);
      return;
    }
    const options = visibleItems();
    const current = options.indexOf(document.activeElement);
    const next = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: options.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    options[(next + options.length) % options.length]?.focus();
  };

  const run = (action) => {
    close();
    onAction(action, order);
  };
  const renderItem = (action, className = "") => {
    const props = {
      key: action.key,
      role: "menuitem",
      tabIndex: -1,
      className: `ob-menu__item${action.danger ? " is-danger" : ""}${className}`,
      "data-icon": action.icon,
    };
    const content = <><BoardIcon name={action.icon} size={19} strokeWidth={2.1} />{action.label}</>;
    if (action.href) {
      return <a {...props} key={props.key} href={action.href} target="_blank" rel="noopener noreferrer" onClick={() => change(false)}>{content}</a>;
    }
    return <button {...props} key={props.key} type="button" onClick={() => run(action)}>{content}</button>;
  };

  return (
    <div className="ob-more" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={buttonRef}
        className="ob-more__button"
        aria-label={`Más acciones de ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => change(!open)}
      >
        <BoardIcon name="dots" size={20} />
      </button>
      {open && (
        <div className={`ob-menu${opensUp ? " is-up" : ""}`} id={menuId} role="menu" aria-label={`Acciones de ${name}`} ref={menuRef}>
          {items.slice(0, 1).map((action) => renderItem(action))}
          {quick.filter((action) => !action.disabled).map((action) => renderItem(action, " ob-menu__item--quick"))}
          {items.slice(1).map((action) => renderItem(action))}
        </div>
      )}
    </div>
  );
}
