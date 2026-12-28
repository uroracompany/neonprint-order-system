// What Producción reads and writes (ADR 0010). Each command answers { data, error }.
import { supabase } from "../../supabaseClient";
import { PRODUCTION_TRACKING_STATUS_OPTIONS } from "../utils/constants";
import { PRODUCTION_ORDER_SELECT } from "../utils/orderListSelect";
import { readAllRows } from "../utils/readAllRows";
import { getRecentStart } from "../utils/recentOrders";
import { shortenFileName } from "../utils/fileValidation";
import { getOrderActionError } from "../utils/orderStale";
import { buildStorageSafeFileName, uploadOrderAsset } from "../utils/uploadOrderAsset";

// The orders in Producción, and the ones that left it in the last days, to find a file that was finished.
export const listProductionOrders = () => readAllRows(() => supabase
  .from("orders")
  .select(PRODUCTION_ORDER_SELECT)
  .in("status", PRODUCTION_TRACKING_STATUS_OPTIONS)
  .or(`status.in.(in_Production,in_Termination),updated_at.gte."${getRecentStart()}"`)
  .order("created_at", { ascending: false })
  .order("id"));

// What Entrega sent back and is not finished yet: [{ order_id, returning_delivery_id, returned_files }].
export const listReturnedWork = (orderIds) => (
  orderIds.length ? supabase.rpc("get_active_delivery_rework_context", { p_order_ids: orderIds }) : Promise.resolve({ data: [], error: null })
);

export const readProductionArea = (code) => supabase.from("production_areas").select("code,label,producer_role,leader_id").eq("code", code).maybeSingle();

export const listPrinters = () => supabase.from("production_printers").select("id,name,print_type,is_active").order("print_type").order("name");

export const listProductionAreas = () => supabase.from("production_areas").select("code,label,producer_role,leader_id").eq("is_active", true);

/** What the shop still has to make, one row for each file. */
export const listOpenWork = () => readAllRows(() => supabase
  .from("order_production_files")
  .select("id,status,production_area_code,print_type,printer_id,machine_started_at,stop_reason,assigned_to,order:orders!inner(status)")
  .eq("order.status", "in_Production")
  .in("status", ["pending", "in_production"])
  .order("id"));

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

// What is wrong with a file, for Diseño, with what was uploaded to show it; without words, it is taken back.
export const reportFileProblem = (fileId, problem, fileIds = []) => supabase.rpc("report_production_file_problem", { p_file_id: fileId, p_problem: problem, p_file_ids: fileIds });

// Stops these files where they are, with why; without words, they go on (ADR 0019). Answers the ones that changed.
export const stopFiles = (fileIds, reason) => supabase.rpc("stop_production_files", { p_file_ids: fileIds, p_reason: reason });

/** Uploads what shows a problem. Answers { fileId } or { problem }. */
export async function uploadProblemFile(orderId, file, onProgress) {
  try {
    const { fileId } = await uploadOrderAsset({ bucket: "order-docs", path: `orders/${orderId}/ref-images/${buildStorageSafeFileName(file, "problema-")}`, file, onProgress, returnMetadata: true });
    return fileId ? { fileId } : { problem: "No se pudo registrar el archivo. Inténtalo de nuevo." };
  } catch (error) {
    return { problem: getOrderActionError(error, `No se pudo subir "${shortenFileName(file.name)}".`, "production-problem") };
  }
}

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
