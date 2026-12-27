// What the client asked for and how urgent it is, written by whoever attends them (ADR 0018). Each change is a database function
// that checks the permissions again; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";

/** [{ id, body, created_at, author_name, can_remove, files: [{ id, name, reference }] }], the latest first. */
export const listOrderRequests = (orderId) => supabase.rpc("list_order_requests", { p_order_id: orderId });

export const addOrderRequest = (orderId, { text, fileIds }) => supabase.rpc("add_order_request", { p_order_id: orderId, p_body: text, p_file_ids: fileIds });

export const removeOrderRequest = (requestId) => supabase.rpc("remove_order_request", { p_request_id: requestId });

/** 911 or normal, at any stage before it is delivered. Answers with the order. */
export const setOrderPriority = (orderId, urgent) => supabase.rpc("set_order_priority", { p_order_id: orderId, p_urgent: urgent });
