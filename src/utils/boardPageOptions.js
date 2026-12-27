// How many orders fit in each page of an order board, and whether "create order" opens the list.
import { DESIGNER_CARD_ROWS as CARD_ROWS } from "./designerCardPagination";

const TABLE_PAGE_SIZE = 10;
// Cards fill four rows, whatever fits side by side. On a phone, one under the other, four would be too few.
const PHONE_CARD_PAGE_SIZE = 12;
const getCardPageSize = (columns) => (columns > 1 ? columns * CARD_ROWS : PHONE_CARD_PAGE_SIZE);

// `defaults`: the value each filter of the section has when it does not filter.
export const hasBoardFilters = (filters, defaults) => (
  Object.entries(defaults).some(([key, value]) => filters[key] !== value)
);

// The counter that is filtering the list. `statFilters`: what each counter filters, by id.
export const getActiveStat = (filters, statFilters, defaults) => Object.keys(statFilters).find((id) => (
  !hasBoardFilters(filters, { ...defaults, ...statFilters[id] })
));

// "Create order" opens the list only when nothing is searched or filtered ("Activas" is still the whole work). Among
// the cards it takes the place of one order; in the table it is a row of its own.
export function getBoardPageOptions({ viewMode, columns, search, filters, defaults }) {
  const isCards = viewMode === "cards";
  const showCreate = !search && !hasBoardFilters({ ...filters, archive: filters.archive === "active" ? "all" : filters.archive }, defaults);
  return { pageSize: isCards ? getCardPageSize(columns) : TABLE_PAGE_SIZE, reserveFirstSlot: isCards && showCreate, showCreate };
}

// The same sizes for a list without a "create" card nor filters that change it.
export const getPlainPageOptions = ({ viewMode, columns }) => ({ pageSize: viewMode === "cards" ? getCardPageSize(columns) : TABLE_PAGE_SIZE });

// The ones of a list that is only seen as a table.
export const getTablePageOptions = (layout) => getPlainPageOptions({ ...layout, viewMode: "table" });
