import { useMemo } from "react";
import { readBusinessAnalytics } from "../services/adminBusinessService";
import { presentAnalytics } from "../utils/businessAnalyticsView";
import { usePeriodNumbers } from "./usePeriodNumbers";

/** The numbers of Analítica of a period. `view`: presentAnalytics, or null the first time. The rest is usePeriodNumbers. */
export function useBusinessAnalytics(kind, step) {
  const { data, ...state } = usePeriodNumbers(readBusinessAnalytics, kind, step, "los números de Analítica");
  const view = useMemo(() => data && presentAnalytics(data.numbers, data), [data]);
  return { ...state, view, costs: data?.numbers.costs.at(-1) || null };
}
