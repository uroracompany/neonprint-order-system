import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { AuthContext } from "../contexts/authStateContext";
import { mayBeAnything } from "../utils/orderChanges";
import { toUserMessage } from "../utils/userFacingError";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";

export function useOrderParticipation(orderId) {
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(Boolean(orderId));
  const [error, setError] = useState(null);
  const [loadedOrderId, setLoadedOrderId] = useState(null);
  const requestIdRef = useRef(0);

  const fetchTimeline = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (!orderId) {
      setTimeline([]);
      setError(null);
      setLoading(false);
      setLoadedOrderId(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error } = await supabase.rpc("get_order_participation_timeline", {
        p_order_id: orderId,
      });

      if (error) throw error;
      if (requestId !== requestIdRef.current) return;
      setTimeline(Array.isArray(data) ? data : []);
      setLoadedOrderId(orderId);
    } catch (e) {
      if (requestId !== requestIdRef.current) return;
      console.error("useOrderParticipation error:", e);
      setError(toUserMessage(e, "Error al cargar historial", { context: "useOrderParticipation" }).message);
      setTimeline([]);
      setLoadedOrderId(orderId);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    fetchTimeline();
  }, [fetchTimeline]);

  useOrdersRealtimeSync({
    userId: useContext(AuthContext)?.user?.id,
    scope: "order-history",
    refreshOrders: ({ changes }) => {
      if (mayBeAnything(changes) || changes.some(({ id }) => id === orderId)) return fetchTimeline();
      return undefined;
    },
  });

  const orderChanged = Boolean(orderId && loadedOrderId !== orderId);
  return {
    timeline: orderChanged ? [] : timeline,
    loading: loading || orderChanged,
    error: orderChanged ? null : error,
    refetch: fetchTimeline,
  };
}
