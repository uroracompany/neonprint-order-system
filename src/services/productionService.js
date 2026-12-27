// What Producción reads and writes (ADR 0010). Each command answers { data, error }.
import { supabase } from "../../supabaseClient";
import { PRODUCTION_TRACKING_STATUS_OPTIONS } from "../utils/constants";
import { PRODUCTION_ORDER_SELECT } from "../utils/orderListSelect";
import { getNow } from "../utils/serverTime";

const DAYS_KEPT = 30;

// The orders in Producción, and the ones that left it in the last days, to find a file that was finished.
export const listProductionOrders = () => {
  const since = new Date(getNow().getTime() - DAYS_KEPT * 24 * 60 * 60 * 1000).toISOString();
  return supabase
    .from("orders")
    .select(PRODUCTION_ORDER_SELECT)
    .in("status", PRODUCTION_TRACKING_STATUS_OPTIONS)
    .or(`status.in.(in_Production,in_Termination),updated_at.gte.${since}`)
    .order("created_at", { ascending: false });
};

// What Entrega sent back and is not finished yet: [{ order_id, returning_delivery_id, returned_files }].
export const listReturnedWork = (orderIds) => (
  orderIds.length ? supabase.rpc("get_active_delivery_rework_context", { p_order_ids: orderIds }) : Promise.resolve({ data: [], error: null })
);

export const readProductionArea = (code) => supabase.from("production_areas").select("code,label,producer_role,leader_id").eq("code", code).maybeSingle();

export const listPrinters = () => supabase.from("production_printers").select("id,name,print_type,is_active").order("print_type").order("name");

export const listProductionAreas = () => supabase.from("production_areas").select("code,label,producer_role,leader_id").eq("is_active", true);

/** What the shop still has to make, one row for each file. */
export const listOpenWork = () => supabase
  .from("order_production_files")
  .select("id,status,production_area_code,print_type,printer_id,machine_started_at,assigned_to,order:orders!inner(status)")
  .eq("order.status", "in_Production")
  .in("status", ["pending", "in_production"]);

export const listFileThumbnails = (orderFileIds) => supabase
  .from("order_file_thumbnails")
  .select("order_file_id,data_url,lqip,width,height")
  .in("order_file_id", orderFileIds);

// Every file of an order, of any area, without its address.
export const listOrderFilesOverview = (orderId) => supabase.rpc("get_production_order_files_overview", { p_order_id: orderId });

export const startFile = (fileId, started = true) => supabase.rpc("start_production_file", { p_file_id: fileId, p_started: started });

export const setFileStatus = (fileId, status, deliveryId = null) => supabase.rpc("update_production_file_status", {
  p_file_id: fileId,
  p_next_status: status,
  p_delivery_id: deliveryId,
});

// Whether finishing this file finishes the order, which then goes to Entrega.
export const isLastFile = (fileId) => supabase.rpc("will_complete_production_order", { p_file_id: fileId });

// What is wrong with a file, for Diseño; without words, it is taken back.
export const reportFileProblem = (fileId, problem) => supabase.rpc("report_production_file_problem", { p_file_id: fileId, p_problem: problem });

export const setFileType = (fileId, type) => supabase.rpc("set_production_file_type", { p_file_id: fileId, p_print_type: type });

// Without a printer, the file goes back to the leader.
export const assignPrinter = (fileId, printerId) => supabase.rpc("assign_production_printer", { p_file_id: fileId, p_printer_id: printerId });

export const listTeammates = (orderId) => supabase.rpc("get_production_file_transfer_candidates", { p_order_id: orderId });

export const transferFile = (file, userId) => supabase.rpc("transfer_production_files", {
  p_order_id: file.order_id,
  p_target_user_id: userId,
  p_files: [{ id: file.id, expected_updated_at: file.updated_at }],
});

// Administración
export const setAreaLeader = (areaCode, leaderId) => supabase.rpc("set_production_area_leader", { p_area_code: areaCode, p_leader_id: leaderId });

export const savePrinter = ({ id = null, name, type, isActive = true }) => supabase.rpc("save_production_printer", {
  p_id: id,
  p_name: name,
  p_print_type: type,
  p_is_active: isActive,
});
