import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isInvoiceFlowOn, listInvoices } from "../services/invoicesService";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";

const NOTHING = [];
const EMPTY = { enabled: false, invoices: NOTHING, collectedToday: 0, creditBalance: 0, loaded: false, failed: false };
const REALTIME_TABLES = ["orders"];
const SEARCH_DELAY_MS = 300;
const SEARCH_LENGTH = 3;

const toList = (data) => (Array.isArray(data?.invoices) ? data.invoices : NOTHING);

/**
 * The invoices of Caja or Administración, kept up to date in real time: every open one and the ones of the last month. The older
 * ones come when they are looked for (`search`).
 * - enabled: new orders come with an invoice. isInUse: there is something to show, also with the switch off.
 */
export function useInvoiceList(userId, search = "") {
  const [state, setState] = useState(EMPTY);
  const [found, setFound] = useState(NOTHING);
  const versionRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return false;
    const version = ++versionRef.current;
    const [flow, list] = await Promise.all([isInvoiceFlowOn(), listInvoices()]);
    if (version !== versionRef.current) return true;
    const error = flow.error || list.error;
    if (error) {
      console.warn("No se pudieron cargar las facturas:", error.message || error);
      setState((current) => ({ ...current, failed: true }));
      return false;
    }
    setState({
      enabled: flow.data === true,
      invoices: toList(list.data),
      collectedToday: Number(list.data.collected_today),
      creditBalance: Number(list.data.credit_balance),
      loaded: true,
      failed: false,
    });
    return true;
  }, [userId]);

  useEffect(() => {
    void refresh();
    return () => {
      versionRef.current += 1;
      setState(EMPTY);
    };
  }, [refresh]);
  useOrdersRealtimeSync({ userId, scope: "invoices", refreshOrders: refresh, tables: REALTIME_TABLES });

  const text = search.trim();
  useEffect(() => {
    if (text.length < SEARCH_LENGTH) {
      setFound(NOTHING);
      return undefined;
    }
    let current = true;
    const timer = setTimeout(async () => {
      const { data, error } = await listInvoices(text);
      if (current && !error) setFound(toList(data));
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  // What the list already has is newer than what the search answered.
  const { invoices } = state;
  const all = useMemo(() => {
    if (!found.length) return invoices;
    const known = new Set(invoices.map((invoice) => invoice.id));
    return [...invoices, ...found.filter((invoice) => !known.has(invoice.id))];
  }, [found, invoices]);

  return {
    ...state,
    all,
    isInUse: state.enabled || invoices.length > 0,
    loading: !state.loaded && !state.failed,
    refresh,
  };
}
