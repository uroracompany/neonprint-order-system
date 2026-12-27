import { useCallback, useContext, useEffect, useState } from "react";
import { AuthContext } from "../contexts/authStateContext";
import { listOrderRequests } from "../services/orderRequestsService";
import { mayBeAnything } from "../utils/orderChanges";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useReadings } from "./useReadings";

const NOTHING = { orderId: null, requests: [], failed: false };

/** What the client asked for in one order, always up to date: { requests, isReady, failed, refresh }. */
export function useOrderRequests(orderId) {
  const [state, setState] = useState(NOTHING);
  const { begin, reset } = useReadings();

  const refresh = useCallback(async () => {
    const { accept, fail } = begin();
    const { data, error } = await listOrderRequests(orderId);
    if (error) {
      if (!fail(error)) return true;
      console.warn("No se pudo leer lo que pidió el cliente:", error.message || error);
      setState((current) => (current.orderId === orderId ? current : { ...NOTHING, orderId, failed: true }));
      return false;
    }
    if (accept()) setState({ orderId, requests: Array.isArray(data) ? data : [], failed: false });
    return true;
  }, [begin, orderId]);

  useEffect(() => {
    void refresh();
    return reset;
  }, [refresh, reset]);
  useOrdersRealtimeSync({
    userId: useContext(AuthContext)?.user?.id,
    scope: "order-requests",
    refreshOrders: ({ changes }) => (mayBeAnything(changes) || changes.some(({ id }) => id === orderId) ? refresh() : undefined),
  });

  const isReady = state.orderId === orderId;
  return { requests: isReady ? state.requests : NOTHING.requests, isReady, failed: isReady && state.failed, refresh };
}
