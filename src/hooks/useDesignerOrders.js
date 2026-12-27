import { useCallback, useEffect, useState } from "react";
import { shouldMarkDesignerOrderEdited } from "../utils/designerOrderEdits";
import { HANDOVER_COLUMNS } from "../utils/handover";
import { keepRecentOrders } from "../utils/recentOrders";
import { useOlderOrders } from "./useOlderOrders";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";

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
  "express",
  "order_production_files(id, order_id, order_file_id, url, filename, public_label, production_area_code, print_type, printer_id, machine_started_at, material_names, termination_name, design_asset_role, problem, problem_at, problem_file_ids, stop_reason, stopped_at)",
  "order_production_assignments(production_area_code, assigned_to)",
  "order_files(id, order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, deleted_at, uploaded_by)",
  "delivery_id",
  "delivered_at",
  "delivery_note",
  HANDOVER_COLUMNS,
].join(", ");
const OF_DESIGNER = { column: "designer_id", select: DESIGNER_ORDER_SELECT };
const EDITED_STORAGE_KEY = "pd_edited_orders";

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
 * The orders assigned to a designer, kept up to date in real time, and which ones someone else changed since they opened
 * them. `options`: { search, openId }. The rest is as in useOlderOrders.
 */
export function useDesignerOrders(userId, options = {}) {
  const [edited, setEdited] = useState(readEdited);
  const { refresh, ...own } = useOlderOrders(useOwnOrders({
    ...OF_DESIGNER,
    userId,
    narrow: keepRecentOrders,
    section: "Diseño",
    onShow: (previous, orders) => setEdited((current) => getEditedOrders(current, previous, orders, userId)),
  }), { ...OF_DESIGNER, ...options, userId });

  const markSeen = useCallback((orderId) => {
    setEdited((current) => {
      if (!current[orderId]) return current;
      const next = { ...current };
      delete next[orderId];
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(EDITED_STORAGE_KEY, JSON.stringify(edited));
    } catch {
      // Without browser storage the marks last while the screen is open.
    }
  }, [edited]);

  useOrdersRealtimeSync({ userId, scope: "designer", refreshOrders: refresh });

  return { ...own, refresh, edited, markSeen };
}
