import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdminEnv, internalError, jsonResponse } from "./admin-user-utils.js";

const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CLOSED_STATUSES = new Set(["in_Delivered", "cancelled"]);
// A link stops working this long after its order was delivered or cancelled.
export const CLOSED_LINK_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const notFound = () => jsonResponse(404, { error: "No se encontro la orden." });

function isExpired(order, events, now) {
  if (!CLOSED_STATUSES.has(order.status)) return false;
  const closedAt = events.filter((event) => event?.new_status === order.status).at(-1)?.created_at || order.updated_at;
  const closedTime = Date.parse(closedAt);
  return Number.isFinite(closedTime) && now - closedTime > CLOSED_LINK_DAYS * DAY_MS;
}

// Anyone holding the link reads this answer, so it lists field by field what the
// page shows. A new column in the SQL function never becomes public by itself.
function toPublicTracking(order, events) {
  const files = Array.isArray(order.production_files) ? order.production_files : [];
  return {
    order: {
      id: String(order.id || "").slice(0, 8),
      status: order.status,
      payment_status: order.payment_status,
      created_at: order.created_at,
      delivery_date: order.delivery_date,
      order_type: order.order_type,
      order_design_type: order.order_design_type,
      cancellation_reason: order.cancellation_reason,
      production_files: files.map((file) => ({
        file_index: file.file_index,
        display_label: file.display_label,
        production_area_label: file.production_area_code ? file.production_area_label : null,
        status: file.status,
      })),
    },
    events: events.map((event) => ({ new_status: event.new_status, created_at: event.created_at })),
  };
}

// This handler deliberately uses the server credential: the public tracking
// function itself is private, so anonymous clients can never invoke it through
// PostgREST.  A malformed or unknown token receives the same response.
export async function handlePublicTracking(payload = {}, env = process.env) {
  const token = String(payload?.token || "").trim();
  if (!TOKEN_PATTERN.test(token)) return notFound();

  const envResult = getSupabaseAdminEnv(env);
  if (envResult.error) return envResult.error;
  const supabaseAdmin = createClient(envResult.supabaseUrl, envResult.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabaseAdmin.rpc("get_public_order_tracking", { p_token: token });
  if (error) return internalError("No se pudo consultar el seguimiento.", "PUBLIC_TRACKING_LOOKUP_FAILED");
  const tracking = Array.isArray(data) ? data[0] : data;
  if (!tracking?.order) return notFound();
  const events = Array.isArray(tracking.events) ? tracking.events : [];
  if (isExpired(tracking.order, events, Date.now())) return notFound();
  return jsonResponse(200, toPublicTracking(tracking.order, events));
}
