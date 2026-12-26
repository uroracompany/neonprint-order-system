import { useRef, useState } from "react";
import { getPageOfOffset, getPageWindow } from "../utils/pageWindow";
import { useSavedViewMode } from "./useSavedViewMode";

/**
 * Page, view and cards per row of an order board. The other view, or another number of cards side by side, opens on
 * the same part of the list. `getPageOptions({ viewMode, columns })` says how many orders fit in each page.
 */
export function useBoardLayout(screen, userId, getPageOptions) {
  const [viewMode, saveViewMode] = useSavedViewMode(screen, userId);
  // How many cards fit side by side; the board measures it before it is painted.
  const [cardColumns, setCardColumns] = useState(null);
  const [page, setPage] = useState(1);
  // Remembered, so that resizing the window back and forth returns to the same page.
  const placeRef = useRef({ page: 1, offset: 0 });

  const changeLayout = (next) => {
    const layout = { viewMode, columns: cardColumns };
    const place = placeRef.current;
    const offset = place.page === page ? place.offset : getPageWindow({ ...getPageOptions(layout), page }).offset;
    const nextPage = getPageOfOffset({ ...getPageOptions({ ...layout, ...next }), offset });
    placeRef.current = { page: nextPage, offset };
    setPage(nextPage);
  };

  return {
    page,
    setPage,
    viewMode,
    changeViewMode: (nextView) => {
      changeLayout({ viewMode: nextView });
      saveViewMode(nextView);
    },
    cardColumns,
    changeCardColumns: (columns) => {
      if (columns === cardColumns) return;
      changeLayout({ columns });
      setCardColumns(columns);
    },
    pageOptions: getPageOptions({ viewMode, columns: cardColumns }),
    isPageSizeKnown: viewMode !== "cards" || cardColumns !== null,
  };
}
