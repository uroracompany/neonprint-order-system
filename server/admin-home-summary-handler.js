import { createClient } from "@supabase/supabase-js";
import { requireAdmin } from "./auth-middleware.js";
import { ADMIN_ORDER_LIST_SELECT } from "./admin-list-orders-handler.js";
import { describeOrderAttention, getBusinessToday } from "./admin-order-attention.js";
import { getSupabaseAdminEnv, internalError, jsonResponse } from "./admin-user-utils.js";

const PAGE_SIZE = 1000;
const ATTENTION_ROWS = 5;
const STAGES = ["Pending", "in_Design", "in_Quote", "in_Production", "in_Termination", "in_Completed"];
const ACTIVE_ORDERS = "is_archived_admin.is.false,is_archived_admin.is.null";
// The business calendar (BUSINESS_TIME_ZONE) is UTC-4 all year.
const BUSINESS_OFFSET = "-04:00";

const FLOW = [...STAGES, "in_Delivered"];
const BACKWARD_MOVES = FLOW.slice(0, -1)
  .map((target, index) => `and(new_status.eq.${target},old_status.in.(${FLOW.slice(index + 1).join(",")}))`)
  .join(",");

const addDays = (dateKey, days) => {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const PERIOD_START = {
  today: (today) => today,
  // Weeks start on Monday.
  week: (today) => addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7)),
  month: (today) => `${today.slice(0, 7)}-01`,
  year: (today) => `${today.slice(0, 4)}-01-01`,
};

export const getHomePeriodStart = (period, now) => (
  new Date(`${PERIOD_START[period](getBusinessToday(now))}T00:00:00${BUSINESS_OFFSET}`).toISOString()
);

export function summarizeOrders(orders, now) {
  const stages = Object.fromEntries(STAGES.map((status) => [status, 0]));
  const receivable = { total: 0, unpaid: 0, partial: 0, credit: 0 };
  const attention = [];
  let inProgress = 0;
  let overdue = 0;
  let stalled = 0;

  for (const order of orders) {
    const state = describeOrderAttention(order, now);
    if (Object.hasOwn(stages, order.status)) stages[order.status] += 1;
    if (state.inProgress) inProgress += 1;
    if (state.daysOverdue > 0) overdue += 1;
    if (state.daysStalled > 0) stalled += 1;
    if (state.receivable) {
      receivable.total += 1;
      if (order.payment_status === "parcial") receivable.partial += 1;
      else if (order.payment_status === "credito") receivable.credit += 1;
      else receivable.unpaid += 1;
    }
    if (state.daysOverdue > 0 || state.daysStalled > 0) {
      attention.push({ id: order.id, days_overdue: state.daysOverdue, days_stalled: state.daysStalled });
    }
  }

  // Overdue first (the longest delay on top), then the ones that have waited longest in their stage.
  attention.sort((a, b) => b.days_overdue - a.days_overdue || b.days_stalled - a.days_stalled);
  return { in_progress: inProgress, overdue, stalled, receivable, stages, attention };
}

const loadOpenOrders = async (supabaseAdmin) => {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("id,status,payment_status,delivery_date,status_changed_at")
      .or(ACTIVE_ORDERS)
      .neq("status", "cancelled")
      .or("status.neq.in_Delivered,payment_status.neq.pagado")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
};

const countSince = async (supabaseAdmin, column, since, status = null) => {
  let query = supabaseAdmin.from("orders").select("id", { count: "exact", head: true }).gte(column, since);
  if (status) query = query.eq("status", status);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
};

// Orders that went back to an earlier stage, counted once each however many times they were returned.
const countReturned = async (supabaseAdmin, since) => {
  const orderIds = new Set();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin
      .from("order_events")
      .select("id,order_id")
      .eq("event_type", "order_updated")
      .gte("created_at", since)
      .or(BACKWARD_MOVES)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    (data || []).forEach((event) => orderIds.add(event.order_id));
    if (!data || data.length < PAGE_SIZE) return orderIds.size;
  }
};

const loadAttentionOrders = async (supabaseAdmin, attention) => {
  const top = attention.slice(0, ATTENTION_ROWS);
  if (top.length === 0) return [];
  const { data: orders, error } = await supabaseAdmin
    .from("orders").select(ADMIN_ORDER_LIST_SELECT).in("id", top.map((item) => item.id));
  if (error) throw error;
  const sellerIds = [...new Set((orders || []).map((order) => order.seller_id).filter(Boolean))];
  const sellers = sellerIds.length > 0
    ? await supabaseAdmin.from("profiles").select("id,name").in("id", sellerIds)
    : { data: [] };
  if (sellers.error) throw sellers.error;
  const ordersById = new Map((orders || []).map((order) => [order.id, order]));
  const sellerNames = new Map((sellers.data || []).map((seller) => [seller.id, seller.name]));
  return top.filter((item) => ordersById.has(item.id)).map(({ id, ...reasons }) => {
    const order = ordersById.get(id);
    return { ...reasons, seller_name: sellerNames.get(order.seller_id) || null, order };
  });
};

export async function handleAdminHomeSummary(payload = {}, env = process.env) {
  const auth = await requireAdmin(env.authHeader, env);
  if (!auth.authorized) return jsonResponse(auth.status || 403, { error: auth.error, code: auth.code });
  const period = payload?.period ?? "month";
  if (typeof period !== "string" || !Object.hasOwn(PERIOD_START, period)) {
    return jsonResponse(400, { error: "Período no válido.", code: "INVALID_PERIOD" });
  }
  const envResult = getSupabaseAdminEnv(env);
  if (envResult.error) return envResult.error;
  const supabaseAdmin = createClient(envResult.supabaseUrl, envResult.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const since = getHomePeriodStart(period, env.now);
    const [orders, created, delivered, cancelled, returned] = await Promise.all([
      loadOpenOrders(supabaseAdmin),
      countSince(supabaseAdmin, "created_at", since),
      countSince(supabaseAdmin, "delivered_at", since, "in_Delivered"),
      countSince(supabaseAdmin, "cancelled_at", since, "cancelled"),
      countReturned(supabaseAdmin, since),
    ]);
    const { attention, ...summary } = summarizeOrders(orders, env.now);
    return jsonResponse(200, {
      ...summary,
      attention: { total: attention.length, items: await loadAttentionOrders(supabaseAdmin, attention) },
      period: { key: period, created, delivered, cancelled, returned },
    });
  } catch (error) {
    console.error("[admin-home] summary failed", error?.code || error?.message);
    return internalError("No se pudo cargar el resumen de Inicio.", "HOME_SUMMARY_FAILED");
  }
}
