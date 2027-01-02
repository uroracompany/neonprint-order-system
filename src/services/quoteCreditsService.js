// What Control de caja reads and saves of the credits. The functions of the database check the permissions and the version again; these
// wrappers return { data, error }.
import { supabase } from "../../supabaseClient";
import { loadQuoteCreditWorkspace, normalizeCreditRow } from "../utils/quoteCreditWorkspace";

const REMINDERS_PAGE = 200;
const REMINDER_FIELDS = "id,created_by,client_id,remind_at,note,status,last_shown_at,acknowledged_at,created_at,updated_at,visibility_scope,notified_at,acknowledged_by,updated_by";

// Every invoice on credit, with its client and its order.
export async function listCredits() {
  try {
    return { data: (await loadQuoteCreditWorkspace(supabase)).map(normalizeCreditRow), error: null };
  } catch (error) {
    return { data: null, error };
  }
}

// The reminders that nobody has attended yet.
export async function listCreditReminders() {
  const reminders = [];
  for (;;) {
    let query = supabase
      .from("credit_custom_reminders")
      .select(REMINDER_FIELDS)
      .in("status", ["scheduled", "due"])
      .order("id", { ascending: true })
      .limit(REMINDERS_PAGE);
    const lastId = reminders.at(-1)?.id;
    if (lastId) query = query.gt("id", lastId);
    const { data, error } = await query;
    if (error || !Array.isArray(data)) return { data: null, error: error || new Error("No se pudieron leer los recordatorios.") };
    reminders.push(...data);
    if (data.length < REMINDERS_PAGE) return { data: reminders, error: null };
    if (!data.at(-1)?.id || data.at(-1).id === lastId) return { data: null, error: new Error("No se pudieron leer todos los recordatorios.") };
  }
}

/**
 * Marks the invoices as paid. It is saved only if they are still as they were seen: `items`, rows of listCredits. `method`: how
 * the client paid, for the ones that carry the invoice of their order.
 */
export async function settleCredits(items, { notes, method }) {
  const orderIds = items.map((item) => item.order_id);
  const params = {
    p_order_ids: orderIds,
    p_expected_versions: Object.fromEntries(items.map((item) => [item.order_id, {
      receivable_updated_at: item.updated_at,
      order_updated_at: item.order?.updated_at,
    }])),
    p_notes: notes || null,
  };
  const { data, error } = await (method
    ? supabase.rpc("settle_invoiced_credits", { ...params, p_method: method })
    : supabase.rpc("settle_credit_orders_checked", { ...params, p_receipt_url: null }));
  if (error) return { data: null, error };
  const resolved = new Set(data?.resolved_order_ids || []);
  if (Number(data?.resolved_count) !== orderIds.length || !orderIds.every((id) => resolved.has(id))) {
    return { data: null, error: new Error("No se pudo confirmar el resultado de la liquidación. Revisa la cartera actualizada.") };
  }
  return { data, error: null };
}

/** The reminder of a client that all of Control de caja shares. `reminder`: the one that is changed; without it a new one is made. */
export const saveCreditReminder = ({ clientId, reminder, remindAt, note }) => {
  const values = { p_remind_at: remindAt, p_note: note };
  return reminder
    ? supabase.rpc("update_credit_client_reminder", { p_reminder_id: reminder.id, p_expected_updated_at: reminder.updated_at, ...values })
    : supabase.rpc("create_credit_client_reminder", { p_client_id: clientId, ...values });
};

export async function acknowledgeCreditReminder(reminder) {
  const { data, error } = reminder.visibility_scope === "cashier_shared"
    ? await supabase.rpc("acknowledge_credit_custom_reminder_checked", { p_reminder_id: reminder.id, p_expected_updated_at: reminder.updated_at })
    : await supabase.rpc("acknowledge_credit_custom_reminder", { p_reminder_id: reminder.id });
  if (error || data === true) return { data, error };
  return { data: null, error: new Error("No se pudo confirmar la atención del recordatorio.") };
}

// Sends the notifications of the reminders whose time has come.
export const dispatchDueReminders = () => supabase.rpc("dispatch_due_credit_reminder_notifications");

// The notice of what is still to be collected, which comes back from time to time.
export const isPendingAlertDue = () => supabase.rpc("credit_pending_alert_is_due");
export const acknowledgePendingAlert = () => supabase.rpc("acknowledge_credit_pending_alert");
