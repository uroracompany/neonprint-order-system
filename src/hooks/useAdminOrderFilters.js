// Filters of the admin's orders list. One object, so changing any filter also goes back to the first page.
import { useCallback, useMemo, useState } from "react";
import { NO_CLIENT_FILTER_VALUE } from "../utils/clients";
import { IN_PROGRESS_STATUSES } from "../utils/orderAttention";

export const DEFAULT_ORDER_FILTERS = {
  view: "in_progress",
  search: "",
  status: "all",
  payment: "all",
  client: "all",
  owner: "all",
  date: "all",
};

const viewCanHoldStatus = (view, status) => {
  if (status === "all") return true;
  if (view === "in_progress" || view === "stalled") return IN_PROGRESS_STATUSES.includes(status);
  if (view === "overdue" || view === "attention") return status !== "in_Delivered" && status !== "cancelled";
  return view !== "delivered" || status === "in_Delivered";
};

export default function useAdminOrderFilters() {
  const [{ filters, page }, setState] = useState({ filters: DEFAULT_ORDER_FILTERS, page: 1 });

  const changeFilters = useCallback((next) => setState((current) => {
    const merged = { ...current.filters, ...next };
    if (!viewCanHoldStatus(merged.view, merged.status)) {
      // A tab and a status that exclude each other would always list nothing: the one just chosen wins.
      if (next.status) merged.view = "all";
      else merged.status = "all";
    }
    return { filters: merged, page: 1 };
  }), []);

  const resetFilters = useCallback((next = {}) => setState({ filters: { ...DEFAULT_ORDER_FILTERS, ...next }, page: 1 }), []);
  const setPage = useCallback((next) => setState((current) => ({ ...current, page: next })), []);

  const request = useMemo(() => ({
    page,
    view: filters.view,
    search: filters.search,
    status: filters.status,
    payment: filters.payment,
    dateFilter: filters.date,
    ownerId: filters.owner === "all" ? "" : filters.owner,
    clientId: ["all", NO_CLIENT_FILTER_VALUE].includes(filters.client) ? "" : filters.client,
    withoutClient: filters.client === NO_CLIENT_FILTER_VALUE,
  }), [filters, page]);

  return { filters, page, request, changeFilters, resetFilters, setPage };
}
