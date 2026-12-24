export const DESIGNER_CARD_ROWS = 4;

export function countDesignerGridColumns(gridTemplateColumns) {
  const template = String(gridTemplateColumns || "").trim();
  if (!template || template === "none") return 0;
  return template.split(/\s+/).length;
}

export function getOrderCardPage(items, requestedPage, columns, rows = DESIGNER_CARD_ROWS) {
  const safeItems = Array.isArray(items) ? items : [];
  const safeColumns = Math.max(1, Number(columns) || 1);
  const safeRows = Math.max(1, Number(rows) || DESIGNER_CARD_ROWS);
  const pageCapacity = safeColumns * safeRows;
  const totalPages = Math.max(1, Math.ceil(safeItems.length / pageCapacity));
  const page = Math.max(1, Math.min(Math.floor(Number(requestedPage) || 1), totalPages));
  const start = (page - 1) * pageCapacity;

  return { page, totalPages, pageItems: safeItems.slice(start, start + pageCapacity) };
}
