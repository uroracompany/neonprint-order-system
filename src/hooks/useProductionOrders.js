import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listPrinters, listProductionOrders, listReturnedWork, readProductionArea } from "../services/productionService";
import { getAreaPrinters } from "../utils/productionWork";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { usePeopleNames } from "./usePeopleNames";
import { mayBeAnything } from "../utils/orderChanges";
import { useReadings } from "./useReadings";

const EMPTY = { orders: [], returns: {}, area: null, loaded: false, error: null };

const readShop = (areaCode) => Promise.all([readProductionArea(areaCode), listPrinters()]);

/**
 * The orders of Producción that this person works on and the area they work in, kept up to date in real time.
 * - area: { code, label, leaderId, isRoom, printers }. With a leader it is a room (ADR 0010): the orders are the ones of everybody.
 * - returns: { [orderId]: { returning_delivery_id, returned_files } }, or null while it could not be read. names: of the people in them.
 * - revision: changes with every reading, for what a page reads by itself.
 * `refresh` answers whether it could read them; what is on screen stays if it could not. `patchFile(row)` shows what a command
 * just answered, before that.
 */
export function useProductionOrders(userId, areaCode) {
  const [state, setState] = useState(EMPTY);
  const [revision, setRevision] = useState(0);
  const { begin, reset } = useReadings();
  // The area and its printers, which a change of an order never moves.
  const shopRef = useRef(null);

  const refresh = useCallback(async ({ changes } = {}) => {
    if (!userId || !areaCode) return false;
    const { accept, fail } = begin(changes);
    setState((current) => (current.error ? { ...current, error: null } : current));
    const [orders, [area, printers]] = await Promise.all([listProductionOrders(), !shopRef.current || mayBeAnything(changes) ? readShop(areaCode) : shopRef.current]);
    const returned = orders.data ? await listReturnedWork(orders.data.map((order) => order.id)) : null;
    const error = orders.error || area.error || printers.error || (area.data ? null : new Error("Área no encontrada"));
    if (error) {
      if (!fail(error)) return true;
      console.warn("No se pudieron cargar los trabajos de Producción:", error.message || error);
      setState((current) => (current.loaded ? current : { ...current, error }));
      return false;
    }
    if (!accept()) return true;
    if (returned.error) console.warn("No se pudieron leer las devoluciones de Entrega:", returned.error.message || returned.error);
    shopRef.current = [area, printers];
    const leaderId = area.data.leader_id || null;
    setState({
      orders: orders.data.filter((order) => !order.is_archived && !order.is_archived_admin),
      returns: returned.error ? null : Object.fromEntries((returned.data || []).map((item) => [item.order_id, item])),
      area: { code: areaCode, label: area.data.label, leaderId, isRoom: Boolean(leaderId), printers: getAreaPrinters(printers.data.filter((printer) => printer.is_active), areaCode) },
      loaded: true,
      error: null,
    });
    setRevision((value) => value + 1);
    return true;
  }, [areaCode, begin, userId]);

  const patchFile = useCallback((row) => {
    setState((current) => ({
      ...current,
      orders: current.orders.map((order) => (order.id === row.order_id
        ? { ...order, order_production_files: order.order_production_files.map((file) => (file.id === row.id ? { ...file, ...row } : file)) }
        : order)),
    }));
  }, []);

  useEffect(() => {
    reset();
    shopRef.current = null;
    setState(EMPTY);
    void refresh();
    return reset;
  }, [refresh, reset]);
  useOrdersRealtimeSync({ userId, scope: "production", refreshOrders: refresh });

  const people = useMemo(() => state.orders.flatMap((order) => [
    order.seller_id || order.created_by, order.designer_id, ...order.order_production_files.map((file) => file.assigned_to),
  ]), [state.orders]);
  const names = usePeopleNames(people);

  return { ...state, names, revision, loading: !state.loaded && !state.error, refresh, patchFile };
}
