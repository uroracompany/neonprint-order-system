import { useCallback } from "react";
import { getRange, toKey, toShopDay } from "../utils/businessPeriods";
import { getNow } from "../utils/serverTime";
import { useLatestRead } from "./useLatestRead";

/**
 * The numbers of a period of Administración (getRange says what `kind` and `step` are). They are read again when the period changes.
 * request({ from, to, before }): a stable function that answers { data, error }. name: for the log.
 * `data`: { numbers, kind, step }, still of the period of before while the new one arrives, or null the first time.
 * `failed`: the numbers of this period could not be read; the ones of another are never left under its name. The rest is useLatestRead.
 */
export function usePeriodNumbers(request, kind, step, name) {
  const read = useCallback(async () => {
    const { from, to, beforeFrom } = getRange(kind, step, toShopDay(getNow()));
    const { data, error } = await request({ from: toKey(from), to: toKey(to), before: toKey(beforeFrom) });
    return { data: data && { numbers: data, kind, step }, error };
  }, [kind, request, step]);
  const state = useLatestRead(read, { name });
  const isOther = Boolean(state.data) && (state.data.kind !== kind || state.data.step !== step);
  return { ...state, failed: state.failed || (isOther && !state.isReading) };
}
