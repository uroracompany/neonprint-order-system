import { ORDER_STATUS, isOrderStatus } from "./constants";

export const DESIGN_ASSET_ROLE = Object.freeze({
  CLIENT_SOURCE: "client_source",
  INTERNAL_DELIVERABLE: "internal_deliverable",
  REFERENCE: "reference",
});

export const buildDesignerGeneralChanges = (form = {}) => ({
  client_id: form.client_id || null,
  order_type: form.order_type,
  description: String(form.description || "").trim(),
  delivery_date: form.delivery_date || null,
  order_design_type: form.order_design_type,
});

export const getActiveDesignerAssetRole = (designType) => (
  designType === "EXTERNAL_DESING"
    ? DESIGN_ASSET_ROLE.CLIENT_SOURCE
    : DESIGN_ASSET_ROLE.INTERNAL_DELIVERABLE
);

export const canEditDesignerFullOrder = (order, actorId) => Boolean(
  actorId
  && order?.created_by === actorId
  && order?.designer_id === actorId
  && isOrderStatus(order?.status, ORDER_STATUS.IN_DESIGN)
  && !order?.is_archived
  && !order?.is_archived_designer
  && order?.operational_status !== "blocked"
);

export const getActiveDesignerFiles = (order) => {
  const files = Array.isArray(order?.order_production_files) ? order.order_production_files : [];
  const activeRole = getActiveDesignerAssetRole(order?.order_design_type);

  return files.filter((file) => (
    file?.design_asset_role === activeRole
  ));
};
