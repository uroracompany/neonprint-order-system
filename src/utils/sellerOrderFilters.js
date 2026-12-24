// Filters of the Sales list and how many orders fit in each page.
export const SELLER_FILTER_DEFAULTS = { archive: "all", status: "all", payment: "all", delivery: "all", date: "all", client: "all" };

const TABLE_PAGE_SIZE = 10;
// Twelve cards fill whole rows with 4, 3, 2 or 1 columns.
const CARD_PAGE_SIZE = 12;

export const hasSellerFilters = (filters) => (
  Object.entries(SELLER_FILTER_DEFAULTS).some(([key, value]) => filters[key] !== value)
);

// "Create order" opens the list only when nothing is searched or filtered ("Activas" is still the whole work). Among
// the cards it takes the place of one order; in the table it is a row of its own.
export function getSellerPageOptions({ viewMode, search, filters }) {
  const isCards = viewMode === "cards";
  const showCreate = !search && !hasSellerFilters({ ...filters, archive: filters.archive === "active" ? "all" : filters.archive });
  return { pageSize: isCards ? CARD_PAGE_SIZE : TABLE_PAGE_SIZE, reserveFirstSlot: isCards && showCreate, showCreate };
}
