import { useEffect, useRef } from "react";

const REST_MS = 120;

/**
 * Tells which item of a list the person is about to open: the pointer rests on it or the keyboard reaches it.
 * Each item carries `data-item-id`; spread the returned handlers on the list.
 */
export function useItemIntent(onIntent) {
  const timerRef = useRef(null);
  const itemRef = useRef(null);

  const point = (id) => {
    if (id === itemRef.current) return;
    itemRef.current = id;
    clearTimeout(timerRef.current);
    if (id) timerRef.current = setTimeout(() => onIntent(id), REST_MS);
  };
  const follow = (event) => point(event.target.closest?.("[data-item-id]")?.dataset.itemId ?? null);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  return { onPointerOver: follow, onPointerLeave: () => point(null), onFocus: follow };
}
