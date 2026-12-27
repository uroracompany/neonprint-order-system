import { useLayoutEffect, useRef } from "react";

const MOVE = { duration: 480, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };

/**
 * When something new enters at the top of a list, what was there slides to its new place instead of jumping.
 * `ids`: what the list shows, in order, joined by spaces. `key`: the page and the view; with another one nothing slides.
 */
export function useSlideOnArrival(rootRef, shown, key) {
  const shownRef = useRef({ ids: [], key: null, width: 0, places: new Map() });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ids = shown.split(" ").filter(Boolean);
    const before = shownRef.current;
    const items = [...root.querySelectorAll("[data-item-id]")];
    // Where each one is inside the page, wherever that is scrolled to.
    const places = new Map(items.map((item) => [item.dataset.itemId, { x: item.offsetLeft, y: item.offsetTop }]));
    const width = root.clientWidth;
    shownRef.current = { ids, key, width, places };

    const arrived = before.ids.length ? ids.indexOf(before.ids[0]) : -1;
    const isArrival = arrived > 0 && before.key === key && before.width === width
      && ids.slice(arrived).every((id, index) => id === before.ids[index]);
    if (!isArrival || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    items.forEach((item) => {
      const from = before.places.get(item.dataset.itemId);
      const to = places.get(item.dataset.itemId);
      if (from) item.animate?.([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: "none" }], MOVE);
    });
  }, [key, rootRef, shown]);
}
