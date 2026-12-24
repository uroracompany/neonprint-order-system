// Which rows a page shows. With `reserveFirstSlot` the first place of page 1 belongs to the "create order" card, so
// that page holds one order less and every row of cards stays complete.
export function getPageWindow({ page = 1, pageSize, reserveFirstSlot = false, total = Number.MAX_SAFE_INTEGER }) {
  const size = Math.max(reserveFirstSlot ? 2 : 1, Number(pageSize) || 1);
  const slot = reserveFirstSlot ? 1 : 0;
  const totalPages = Math.max(1, Math.ceil((Math.max(0, total) + slot) / size));
  const current = Math.min(Math.max(1, Math.trunc(Number(page)) || 1), totalPages);
  return {
    page: current,
    totalPages,
    offset: current === 1 ? 0 : (current - 1) * size - slot,
    limit: current === 1 ? size - slot : size,
  };
}

// The page that holds the row at `offset`, to keep the place in the list when the page size changes.
export const getPageOfOffset = ({ offset, pageSize, reserveFirstSlot = false }) => (
  Math.floor((offset + (reserveFirstSlot ? 1 : 0)) / pageSize) + 1
);
