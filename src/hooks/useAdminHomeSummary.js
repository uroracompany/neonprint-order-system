import { useCallback, useEffect, useRef } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminApiFetch } from "../utils/adminApi";
import { queryKeys } from "../utils/queryKeys";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";

// The endpoint accepts 20 requests a minute: a burst of order changes becomes one refresh.
const REALTIME_REFRESH_DELAY_MS = 4000;

async function fetchHomeSummary(period) {
  const { response, result } = await adminApiFetch("/api/admin", { action: "home-summary", period });
  if (response.ok) return result;
  const error = new Error(result?.error || "No se pudo cargar el resumen de Inicio.");
  error.code = result?.code || null;
  error.status = response.status;
  throw error;
}

export default function useAdminHomeSummary({ userId, period }) {
  const queryClient = useQueryClient();
  const timerRef = useRef(null);
  const query = useQuery({
    queryKey: queryKeys.adminHome(userId, period),
    queryFn: () => fetchHomeSummary(period),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
    refetchOnMount: "always",
  });

  const refreshSoon = useCallback(() => {
    if (timerRef.current !== null) return;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminHome(userId) });
    }, REALTIME_REFRESH_DELAY_MS);
  }, [queryClient, userId]);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  useOrdersRealtimeSync({ userId, scope: "admin-home", refreshOrders: refreshSoon });

  return {
    summary: query.data || null,
    error: query.error,
    updating: query.isPlaceholderData,
    refresh: query.refetch,
  };
}
