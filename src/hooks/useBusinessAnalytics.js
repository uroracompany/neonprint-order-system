import { useCallback, useMemo } from "react";
import { readBusinessAnalytics } from "../services/adminBusinessService";
import { getRange, toKey, toShopDay } from "../utils/businessPeriods";
import { presentAnalytics } from "../utils/businessAnalyticsView";
import { getNow } from "../utils/serverTime";
import { useLatestRead } from "./useLatestRead";

/**
 * The numbers of Analítica of a period (getRange says what `kind` and `step` are). They are read again when the period changes.
 * `view`: presentAnalytics, still the one of before while the new one arrives, or null the first time. The rest is useLatestRead.
 */
export function useBusinessAnalytics(kind, step) {
  const read = useCallback(async () => {
    const { from, to, beforeFrom } = getRange(kind, step, toShopDay(getNow()));
    const { data, error } = await readBusinessAnalytics({ from: toKey(from), to: toKey(to), before: toKey(beforeFrom) });
    return { data: data && { numbers: data, kind, step }, error };
  }, [kind, step]);
  const { data, ...state } = useLatestRead(read, { name: "los números de Analítica" });
  const view = useMemo(() => data && presentAnalytics(data.numbers, data), [data]);
  return { ...state, view, costs: data?.numbers.costs.at(-1) || null };
}
