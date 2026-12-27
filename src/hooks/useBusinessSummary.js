import { useCallback } from "react";
import { readBusinessSummary } from "../services/adminBusinessService";
import { useLatestRead } from "./useLatestRead";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";

// It counts the whole month.
const SUMMARY_GAP_MS = 30_000;

/**
 * The numbers of Inicio, kept up to date in real time only while they are seen, because they are the longest thing to read.
 * `month`: "2026-12-01", or null for the one of today. See useLatestRead.
 */
export function useBusinessSummary(userId, month, isShown) {
  const read = useCallback(() => readBusinessSummary(month), [month]);
  const summary = useLatestRead(read, { enabled: Boolean(userId) && isShown, name: "los números del negocio" });
  useOrdersRealtimeSync({ userId: isShown ? userId : null, scope: "admin-business", refreshOrders: summary.refresh, gapMs: SUMMARY_GAP_MS });
  return summary;
}
