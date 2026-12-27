import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isInvoiceFlowOn, listOwnInvoices, readInvoice } from "../services/invoicesService";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { mayBeAnything } from "../utils/orderChanges";
import { useReadings } from "./useReadings";

const NOTHING = [];
const OFF = { enabled: false, invoices: NOTHING, loaded: false };

/**
 * The invoices of the orders of one person, by order, and whether new ones are made (the switch of Administración). While they
 * cannot be read, or if this database has no invoices, the orders follow the flow of always.
 */
export function useOrderInvoices(userId) {
  const [state, setState] = useState(OFF);
  const { begin, reset } = useReadings();
  // The switch, which a change of an order never moves.
  const enabledRef = useRef(false);

  const refresh = useCallback(async ({ changes } = {}) => {
    if (!userId) return false;
    const { accept, fail } = begin(changes);
    const [flow, list] = await Promise.all([mayBeAnything(changes) ? isInvoiceFlowOn() : { data: enabledRef.current }, listOwnInvoices()]);
    const error = flow.error || list.error;
    if (error) {
      if (!fail(error)) return true;
      console.warn("No se pudieron leer las facturas:", error.message || error);
      setState((current) => ({ ...current, loaded: true }));
      return false;
    }
    if (!accept()) return true;
    enabledRef.current = flow.data;
    setState({ enabled: flow.data === true, invoices: list.data, loaded: true });
    return true;
  }, [begin, userId]);

  useEffect(() => {
    void refresh();
    return () => {
      reset();
      setState(OFF);
    };
  }, [refresh, reset]);
  useOrdersRealtimeSync({ userId, scope: "order-invoices", refreshOrders: refresh });

  const byOrder = useMemo(() => Object.fromEntries(state.invoices.map((invoice) => [invoice.order_id, invoice])), [state.invoices]);
  return { enabled: state.enabled, loaded: state.loaded, byOrder, refresh };
}

/** All that one invoice says: its lines and payments. `summary`: the one of the list; null when there is none. */
export function useInvoiceDetail(summary) {
  const [state, setState] = useState({ invoice: null, failed: false });
  const id = summary?.id || null;
  const version = summary?.version;
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return undefined;
    let current = true;
    readInvoice(id).then(({ data, error }) => {
      if (!current) return;
      if (error) console.warn("No se pudo leer la factura:", error.message || error);
      setState((shown) => (data ? { invoice: data, failed: false } : { ...shown, failed: true }));
    });
    return () => { current = false; };
  }, [attempt, id, version]);

  // The one on screen stays while the new version arrives.
  const invoice = id && state.invoice?.id === id ? state.invoice : null;
  return { invoice, isLatest: invoice?.version === version, failed: state.failed && !invoice, retry: () => setAttempt((count) => count + 1) };
}
