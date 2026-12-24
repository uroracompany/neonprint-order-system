// What every modal window does while it is open: it stops the page behind from scrolling, keeps the keyboard inside,
// answers Escape only when it is the window on top, and gives the focus back when it closes.
import { useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const layers = [];
let scrollRestore = null;

const acquireLayer = (id) => {
  if (!layers.length) {
    scrollRestore = { body: document.body.style.overflow, html: document.documentElement.style.overflow };
  }
  layers.push(id);
  document.body.style.overflow = "hidden";
  document.documentElement.style.overflow = "hidden";
};

const releaseLayer = (id) => {
  const index = layers.lastIndexOf(id);
  if (index === -1) return;
  layers.splice(index, 1);
  if (layers.length || !scrollRestore) return;
  document.body.style.overflow = scrollRestore.body;
  document.documentElement.style.overflow = scrollRestore.html;
  scrollRestore = null;
};

const getWindowOf = (element) => element?.closest?.('[aria-modal="true"]') || null;

// Some older windows are not in `layers`. While the focus is in one that opened over this one, the keyboard is theirs.
const isUnderAnotherWindow = (dialog, openedFrom) => {
  const current = getWindowOf(document.activeElement);
  return Boolean(current && dialog && current !== openedFrom && !dialog.contains(current));
};

const trapTab = (event, dialog) => {
  const focusable = [...dialog.querySelectorAll(FOCUSABLE)].filter((element) => (
    element.tabIndex >= 0 && !element.disabled && !element.closest('[hidden], [aria-hidden="true"], [inert]')
  ));
  if (!focusable.length) {
    event.preventDefault();
    dialog.focus({ preventScroll: true });
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && [first, dialog].includes(document.activeElement)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
};

export default function useModalLayer({ open, onEscape, dialogRef, initialFocusRef, returnFocusFallback = null }) {
  const layerIdRef = useRef(Symbol("neonprint-modal"));
  const onEscapeRef = useRef(onEscape);

  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!open) return undefined;

    const layerId = layerIdRef.current;
    const previous = document.activeElement;
    const openedFrom = getWindowOf(previous);
    const fallback = typeof returnFocusFallback === "string"
      ? previous?.closest?.(".pq-root")?.querySelector(returnFocusFallback) || null
      : returnFocusFallback;
    acquireLayer(layerId);

    const frame = window.requestAnimationFrame(() => {
      initialFocusRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (event) => {
      if (layers[layers.length - 1] !== layerId || isUnderAnotherWindow(dialogRef.current, openedFrom)) return;
      if (event.key === "Escape" && onEscapeRef.current) {
        event.preventDefault();
        onEscapeRef.current();
      } else if (event.key === "Tab" && dialogRef.current) {
        trapTab(event, dialogRef.current);
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      releaseLayer(layerId);
      const target = previous?.isConnected ? previous : fallback;
      if (target?.isConnected) target.focus?.({ preventScroll: true });
    };
  }, [dialogRef, initialFocusRef, open, returnFocusFallback]);
}
