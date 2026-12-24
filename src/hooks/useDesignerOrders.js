import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { shouldMarkDesignerOrderEdited } from "../utils/designerOrderEdits";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";

const DESIGNER_ORDER_SELECT = [
  "id",
  "client_id",
  "client_name",
  "client_contact",
  "order_type",
  "created_at",
  "updated_at",
  "updated_by",
  "description",
  "material",
  "termination_type",
  "delivery_date",
  "status",
  "payment_status",
  "order_design_type",
  "production_authorized_at",
  "production_authorized_by",
  "operational_status",
  "is_archived_admin",
  "is_archived",
  "return_reason",
  "returned_to_designer_at",
  "order_file_url",
  "preview_image",
  "reference_images",
  "designer_id",
  "seller_id",
  "created_by",
  "tracking_token",
  "is_archived_designer",
  "quote_id",
  "quantity",
  "order_production_files(id, order_id, order_file_id, url, filename, public_label, production_area_code, material_names, termination_name, design_asset_role)",
  "order_production_assignments(production_area_code, assigned_to)",
  "order_files(id, order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, deleted_at, uploaded_by)",
].join(", ");
const REALTIME_TABLES = ["orders", "order_files", "order_production_files", "order_production_assignments"];
const EDITED_STORAGE_KEY = "pd_edited_orders";
const EMPTY = { orders: [], loaded: false, error: null };

const readEdited = () => {
  try {
    return JSON.parse(localStorage.getItem(EDITED_STORAGE_KEY)) || {};
  } catch {
    return {};
  }
};

// Orders that someone else changed since the designer last opened them, as { [orderId]: time }.
function getEditedOrders(edited, previousOrders, orders, designerId) {
  const previousById = new Map(previousOrders.map((order) => [order.id, order]));
  const next = { ...edited };
  orders.forEach((order) => {
    if (order.updated_by === designerId) delete next[order.id];
    else if (shouldMarkDesignerOrderEdited(previousById.get(order.id), order, designerId)) next[order.id] = Date.now();
  });
  return next;
}

/**
 * The orders assigned to a designer, from the newest to the oldest, kept up to date in real time.
 * `refresh` and `refreshOrder` answer whether they could read them.
 */
export function useDesignerOrders(userId) {
  const [state, setState] = useState(EMPTY);
  const [edited, setEdited] = useState(readEdited);
  const ordersRef = useRef([]);
  const versionRef = useRef(0);

  const show = useCallback((orders) => {
    const previous = ordersRef.current;
    ordersRef.current = orders;
    setEdited((current) => getEditedOrders(current, previous, orders, userId));
    setState({ orders, loaded: true, error: null });
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return false;
    const version = ++versionRef.current;
    setState((current) => (current.error ? { ...current, error: null } : current));
    const { data, error } = await supabase
      .from("orders")
      .select(DESIGNER_ORDER_SELECT)
      .eq("designer_id", userId)
      .order("created_at", { ascending: false });
    if (version !== versionRef.current) return true;
    if (error || !data) {
      console.warn("No se pudieron cargar las órdenes de Diseño:", error?.message || "sin datos");
      // The orders already on screen stay there.
      setState((current) => (current.loaded ? current : { ...current, error: error || new Error("Sin datos") }));
      return false;
    }
    show(data);
    return true;
  }, [show, userId]);

  const refreshOrder = useCallback(async (orderId) => {
    const { data, error } = await supabase
      .from("orders")
      .select(DESIGNER_ORDER_SELECT)
      .eq("id", orderId)
      .eq("designer_id", userId)
      .maybeSingle();
    if (error || !data) {
      if (error) console.warn("No se pudo actualizar la orden:", error.message || error);
      return null;
    }
    show(ordersRef.current.map((order) => (order.id === orderId ? data : order)));
    return data;
  }, [show, userId]);

  // What an action just changed, before the server answers with the whole order.
  const patchOrder = useCallback((orderId, patch) => {
    ordersRef.current = ordersRef.current.map((order) => (order.id === orderId ? { ...order, ...patch } : order));
    setState((current) => ({ ...current, orders: ordersRef.current }));
  }, []);

  const markSeen = useCallback((orderId) => {
    setEdited((current) => {
      if (!current[orderId]) return current;
      const next = { ...current };
      delete next[orderId];
      return next;
    });
  }, []);

  useEffect(() => {
    versionRef.current += 1;
    ordersRef.current = [];
    setState(EMPTY);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    try {
      localStorage.setItem(EDITED_STORAGE_KEY, JSON.stringify(edited));
    } catch {
      // Without browser storage the marks last while the screen is open.
    }
  }, [edited]);

  useOrdersRealtimeSync({ userId, scope: "designer", refreshOrders: refresh, tables: REALTIME_TABLES });

  return { ...state, loading: !state.loaded && !state.error, edited, refresh, refreshOrder, patchOrder, markSeen };
}
