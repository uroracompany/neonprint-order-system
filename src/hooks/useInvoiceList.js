import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isInvoiceFlowOn, listInvoices } from "../services/invoicesService";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { mayBeAnything } from "../utils/orderChanges";
import { useReadings } from "./useReadings";

const NOTHING = [];
const EMPTY = { enabled: false, invoices: NOTHING, ownOrderIds: NOTHING, collectedToday: 0, creditBalance: 0, loaded: false, failed: false };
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
  const { begin, reset } = useReadings();
  // The switch, which a change of an order never moves.
  const enabledRef = useRef(false);

  const refresh = useCallback(async ({ changes } = {}) => {
    if (!userId) return false;
    const { accept, fail } = begin(changes);
    const [flow, list] = await Promise.all([mayBeAnything(changes) ? isInvoiceFlowOn() : { data: enabledRef.current }, listInvoices()]);
    const error = flow.error || list.error;
    if (error) {
      if (!fail(error)) return true;
      console.warn("No se pudieron cargar las facturas:", error.message || error);
      setState((current) => ({ ...current, failed: true }));
      return false;
    }
    if (!accept()) return true;
    enabledRef.current = flow.data;
    setState({
      enabled: flow.data === true,
      invoices: toList(list.data),
      ownOrderIds: list.data.own_order_ids || NOTHING,
      collectedToday: Number(list.data.collected_today),
      creditBalance: Number(list.data.credit_balance),
      loaded: true,
      failed: false,
    });
    return true;
  }, [begin, userId]);

  useEffect(() => {
    void refresh();
    return () => {
      reset();
      setState(EMPTY);
    };
  }, [refresh, reset]);
  useOrdersRealtimeSync({ userId, scope: "invoices", refreshOrders: refresh });

  const text = search.trim();
  useEffect(() => {
    if (text.length < SEARCH_LENGTH) {
      setFound(NOTHING);
      return undefined;
    }
    let current = true;
    const timer = setTimeout(async () => {
      const { data, error } = await listInvoices({ search: text });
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

/**
 * One invoice of the list by its id, or null. The ones that are not in it, because they are older, are asked for.
 * `onMissing()`: there is no such invoice.
 */
export function useListedInvoice({ all, loaded }, id, onMissing) {
  const listed = (id && all.find((invoice) => invoice.id === id)) || null;
  const [older, setOlder] = useState(null);
  const missingRef = useRef(onMissing);
  useEffect(() => { missingRef.current = onMissing; });
  const isWanted = Boolean(id) && loaded && !listed;
  useEffect(() => {
    if (!isWanted) return undefined;
    let current = true;
    listInvoices({ id }).then(({ data, error }) => {
      if (!current) return;
      const [found] = error ? NOTHING : toList(data);
      if (found) setOlder(found);
      else missingRef.current();
    });
    return () => { current = false; };
  }, [id, isWanted]);
  return listed || (id && older?.id === id ? older : null);
}
