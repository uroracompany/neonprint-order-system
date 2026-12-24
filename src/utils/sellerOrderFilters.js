// Filters of the Sales list and how many orders fit in each page.
import { getBoardPageOptions, hasBoardFilters } from "./boardPageOptions";

export const SELLER_FILTER_DEFAULTS = { archive: "all", status: "all", payment: "all", delivery: "all", date: "all", client: "all" };

export const hasSellerFilters = (filters) => hasBoardFilters(filters, SELLER_FILTER_DEFAULTS);

export const getSellerPageOptions = (options) => getBoardPageOptions({ ...options, defaults: SELLER_FILTER_DEFAULTS });
