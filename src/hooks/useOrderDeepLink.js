import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

// Opens the order named by ?orderId= (legacy ?order= too) once the page's orders are loaded. This is the landing point of
// push notifications and notification links. The parameter is always removed afterwards, found or not, so a refresh or a
// manual navigation never reopens it. `openOrder` may change on every render; it is read through a ref.
export const useOrderDeepLink = ({ orders, ready, openOrder }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get("orderId") || searchParams.get("order");
  const openOrderRef = useRef(openOrder);

  useEffect(() => {
    openOrderRef.current = openOrder;
  });

  useEffect(() => {
    if (!requestedId || !ready) return;
    const order = Array.isArray(orders) ? orders.find((candidate) => candidate?.id === requestedId) : null;
    if (order) openOrderRef.current?.(order);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("orderId");
      next.delete("order");
      return next;
    }, { replace: true });
  }, [orders, ready, requestedId, setSearchParams]);
};
