import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";

const EMPTY = { orders: [], loaded: false, error: null };

/**
 * All the orders that belong to one person of a section, from the newest to the oldest.
 * - column: the field of the order that has their id ("designer_id", "quote_id"). select: what is read of each order.
 * - section: its name, for the log. onShow(previous, orders): the list has just been read.
 * `refresh` and `refreshOrder` answer whether they could read them; the ones on screen stay if they could not.
 */
export function useOwnOrders({ userId, column, select, section, onShow }) {
  const [state, setState] = useState(EMPTY);
  const ordersRef = useRef([]);
  const versionRef = useRef(0);
  const onShowRef = useRef(onShow);
  useEffect(() => {
    onShowRef.current = onShow;
  });

  const show = useCallback((orders) => {
    const previous = ordersRef.current;
    ordersRef.current = orders;
    onShowRef.current?.(previous, orders);
    setState({ orders, loaded: true, error: null });
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return false;
    const version = ++versionRef.current;
    setState((current) => (current.error ? { ...current, error: null } : current));
    const { data, error } = await supabase
      .from("orders")
      .select(select)
      .eq(column, userId)
      .order("created_at", { ascending: false });
    if (version !== versionRef.current) return true;
    if (error || !data) {
      console.warn(`No se pudieron cargar las órdenes de ${section}:`, error?.message || "sin datos");
      setState((current) => (current.loaded ? current : { ...current, error: error || new Error("Sin datos") }));
      return false;
    }
    show(data);
    return true;
  }, [column, section, select, show, userId]);

  const refreshOrder = useCallback(async (orderId) => {
    const { data, error } = await supabase
      .from("orders")
      .select(select)
      .eq("id", orderId)
      .eq(column, userId)
      .maybeSingle();
    if (error || !data) {
      if (error) console.warn("No se pudo actualizar la orden:", error.message || error);
      return null;
    }
    show(ordersRef.current.map((order) => (order.id === orderId ? data : order)));
    return data;
  }, [column, select, show, userId]);

  // What an action just changed, before the server answers with the whole order.
  const patchOrder = useCallback((orderId, patch) => {
    ordersRef.current = ordersRef.current.map((order) => (order.id === orderId ? { ...order, ...patch } : order));
    setState((current) => ({ ...current, orders: ordersRef.current }));
  }, []);

  useEffect(() => {
    versionRef.current += 1;
    ordersRef.current = [];
    setState(EMPTY);
    void refresh();
  }, [refresh]);

  return { ...state, loading: !state.loaded && !state.error, refresh, refreshOrder, patchOrder };
}
