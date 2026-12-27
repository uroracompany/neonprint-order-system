import { useLayoutEffect, useRef } from "react";
import { countDesignerGridColumns } from "../utils/designerCardPagination";

// Tells how many columns a responsive grid has: once before the first paint and again whenever its width changes it.
export function useGridColumns(gridRef, onChange) {
  const onChangeRef = useRef(onChange);
  useLayoutEffect(() => { onChangeRef.current = onChange; });

  useLayoutEffect(() => {
    const grid = gridRef.current;
    let shown = 0;
    const measure = () => {
      const columns = Math.max(1, countDesignerGridColumns(window.getComputedStyle(grid).gridTemplateColumns));
      if (columns === shown) return;
      shown = columns;
      onChangeRef.current?.(columns);
    };

    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [gridRef]);
}
