import { useCallback } from "react";
import { readBusinessSummary } from "../services/adminBusinessService";
import { useLatestRead } from "./useLatestRead";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";

const REALTIME_TABLES = ["orders"];

/** The numbers of Inicio, kept up to date in real time. `month`: "2026-12-01", or null for the one of today. See useLatestRead. */
export function useBusinessSummary(userId, month) {
  const read = useCallback(() => readBusinessSummary(month), [month]);
  const summary = useLatestRead(read, { enabled: Boolean(userId), name: "los números del negocio" });
  useOrdersRealtimeSync({ userId, scope: "admin-business", refreshOrders: summary.refresh, tables: REALTIME_TABLES });
  return summary;
}
