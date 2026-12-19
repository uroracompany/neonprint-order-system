export const isOpenCreditReceivable = (item) => item?.status === "open";

export const canSettleCredit = (item) => isOpenCreditReceivable(item) && Boolean(item?.order_id) && item?.can_settle === true;

export function normalizeCreditRow(row) {
  const order = row.order_context || null;
  const client = row.client_context || null;
  return {
    ...row,
    order,
    client,
    clientName: client?.name || order?.client_name || "Cliente sin nombre",
    clientPhone: client?.phone || order?.client_contact || "",
    invoiceNumber: row.invoice_number || order?.invoice_number || "---",
    creditIssuedAt: row.issued_at || row.created_at || null,
  };
}

// The confirmation may shrink after reconciliation. Never add a new invoice
// without an explicit new user selection, even in the all-invoices mode.
export function reconcileCreditSettlement(target, rows) {
  const eligible = new Map(rows.filter(item => item.client_id === target.client?.id && canSettleCredit(item))
    .map(item => [item.order_id, item]));
  const version = item => `${item.updated_at || ""}|${item.order?.updated_at || ""}|${item.invoiceNumber}`;
  const previousVersions = new Map((target.items || []).map(item => [item.order_id, version(item)]));
  const items = target.orderIds.map(id => eligible.get(id)).filter(Boolean);
  const unchanged = items.length === target.orderIds.length
    && items.every(item => previousVersions.get(item.order_id) === version(item));
  return {
    unchanged,
    target: { ...target, items, orderIds: items.map(item => item.order_id), invoices: items.map(item => item.invoiceNumber) },
  };
}

export async function loadQuoteCreditWorkspace(supabase, limit = 200) {
  const rows = [];
  let afterId = null;
  for (;;) {
    const { data, error } = await supabase.rpc("quote_credit_workspace", { p_after_id: afterId, p_limit: limit });
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("No se pudo obtener la cartera de crédito.");
    rows.push(...data);
    if (data.length < limit) return rows;
    const nextId = data.at(-1)?.id;
    if (!nextId || nextId === afterId) throw new Error("No se pudo completar la carga de créditos.");
    afterId = nextId;
  }
}
