import { useEffect, useRef } from "react";
import { canWriteInvoice } from "../utils/invoiceRules";
import { useInvoiceAddress } from "./useInvoiceAddress";

/**
 * The invoice that is open over an order or over the list, for whoever has the order. Its address has the id of the order.
 * - findOrder(id): the order, or null. ready: the orders have loaded. invoices: useOrderInvoices.
 * Answers { order, invoice, canWrite, isOpening, open(order), close }; `order` is null while nothing is open.
 */
export function useInvoicePage({ findOrder, ready, invoices, actorId }) {
  const { id, open, close, leave } = useInvoiceAddress();
  const found = (id && findOrder(id)) || null;
  const invoice = (found && invoices.byOrder[found.id]) || null;
  const canWrite = Boolean(found) && canWriteInvoice(found, invoice, { enabled: invoices.enabled, actorId });
  const isReady = ready && invoices.loaded;
  const order = isReady && (invoice || canWrite) ? found : null;

  // It was voided, or the address leads nowhere.
  const isLost = Boolean(id) && isReady && !order;
  const leaveRef = useRef(leave);
  useEffect(() => { leaveRef.current = leave; });
  useEffect(() => { if (isLost) leaveRef.current(); }, [isLost]);

  return { order, invoice, canWrite, isOpening: Boolean(id) && !isReady, open: (next) => open(next.id), close };
}
