import { useState } from "react";
import { checkPayment } from "../utils/quoteOrderRules";
import { getNow } from "../utils/serverTime";

// What the payment depends on: if someone else changes it, what was being written is no longer valid.
const getVersion = (order) => [order.id, order.status, order.payment_status, order.invoice_number, order.production_authorized_at].join("|");
const start = (order) => ({ version: getVersion(order), status: "", invoice: String(order.invoice_number || ""), problem: "", savedAt: null });

/**
 * The payment of an order while it is being written, for its window and for its page.
 * `onSave(order, draft)` answers { ok, problem, order }: if it was saved, why not, and the order as it was left if something
 * changed. What was written stays when it fails. `canWrite`: false for whoever only reads it. `isSemiAdmin`: getPaymentChoices.
 */
export function usePaymentForm({ order, onSave, canWrite = true, isSemiAdmin = false }) {
  const [state, setState] = useState(() => start(order));
  const [saving, setSaving] = useState(false);
  const hasDraft = Boolean(state.status) || state.invoice.trim() !== String(order.invoice_number || "").trim();

  if (!saving && state.version !== getVersion(order)) {
    setState({
      ...start(order),
      problem: hasDraft && !state.savedAt ? "El pago de esta orden cambió en otro lugar. Revísalo antes de guardar." : "",
      savedAt: state.savedAt,
    });
  }

  const check = checkPayment(order, state, { isSemiAdmin });
  const mode = canWrite && check.choices.length ? check.mode : null;
  const change = (patch) => setState((current) => ({ ...current, ...patch, problem: "", savedAt: null }));

  const save = async () => {
    if (saving || !check.canSave) return false;
    setSaving(true);
    setState((current) => ({ ...current, problem: "" }));
    const { ok, problem = "", order: latest = order } = await onSave(order, state);
    setState((current) => (ok ? { ...current, status: "", savedAt: getNow() } : { ...current, version: getVersion(latest), problem }));
    setSaving(false);
    return ok;
  };

  return {
    ...check,
    mode,
    // The state it has stays chosen until another one is picked.
    chosen: check.status || order.payment_status,
    invoiceText: state.invoice,
    problem: state.problem,
    hint: check.problem,
    savedAt: state.savedAt,
    hasDraft: hasDraft && Boolean(mode),
    saving,
    setStatus: (status) => change({ status: status === order.payment_status ? "" : status }),
    setInvoice: (invoice) => change({ invoice }),
    save,
  };
}
