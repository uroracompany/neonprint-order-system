// Filters of the Sales list and how many orders fit in each page.
import { DESIGNER_CARD_ROWS as CARD_ROWS } from "./designerCardPagination";

export const SELLER_FILTER_DEFAULTS = { archive: "all", status: "all", payment: "all", delivery: "all", date: "all", client: "all" };

const TABLE_PAGE_SIZE = 10;
// Cards fill four rows, as in Design, whatever fits side by side. On a phone, one under the other, four would be too few.
const PHONE_CARD_PAGE_SIZE = 12;
const getCardPageSize = (columns) => (columns > 1 ? columns * CARD_ROWS : PHONE_CARD_PAGE_SIZE);

export const hasSellerFilters = (filters) => (
  Object.entries(SELLER_FILTER_DEFAULTS).some(([key, value]) => filters[key] !== value)
);

// "Create order" opens the list only when nothing is searched or filtered ("Activas" is still the whole work). Among
// the cards it takes the place of one order; in the table it is a row of its own.
export function getSellerPageOptions({ viewMode, columns, search, filters }) {
  const isCards = viewMode === "cards";
  const showCreate = !search && !hasSellerFilters({ ...filters, archive: filters.archive === "active" ? "all" : filters.archive });
  return { pageSize: isCards ? getCardPageSize(columns) : TABLE_PAGE_SIZE, reserveFirstSlot: isCards && showCreate, showCreate };
}
