export const DESIGNER_CARD_ROWS = 4;

export function countDesignerGridColumns(gridTemplateColumns) {
  const template = String(gridTemplateColumns || "").trim();
  if (!template || template === "none") return 0;
  return template.split(/\s+/).length;
}

function getResponsiveCardPage(items, requestedPage, columns, rows, reserveCreateTile) {
  const safeItems = Array.isArray(items) ? items : [];
  const safeColumns = Math.max(1, Number(columns) || 1);
  const safeRows = Math.max(1, Number(rows) || DESIGNER_CARD_ROWS);
  const pageCapacity = safeColumns * safeRows;
  const firstPageCapacity = Math.max(1, pageCapacity - (reserveCreateTile ? 1 : 0));
  const remainingItems = Math.max(0, safeItems.length - firstPageCapacity);
  const totalPages = 1 + Math.ceil(remainingItems / pageCapacity);
  const page = Math.max(1, Math.min(Math.floor(Number(requestedPage) || 1), totalPages));
  const showCreateTile = reserveCreateTile && page === 1;
  const start = showCreateTile ? 0 : firstPageCapacity + (page - 2) * pageCapacity;
  const end = start + (showCreateTile ? firstPageCapacity : pageCapacity);

  return {
    page,
    totalPages,
    pageItems: safeItems.slice(start, end),
    showCreateTile,
  };
}

export function getDesignerCardPage(items, requestedPage, columns, rows = DESIGNER_CARD_ROWS) {
  return getResponsiveCardPage(items, requestedPage, columns, rows, true);
}

export function getOrderCardPage(items, requestedPage, columns, rows = DESIGNER_CARD_ROWS) {
  return getResponsiveCardPage(items, requestedPage, columns, rows, false);
}
