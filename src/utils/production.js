import {
  PRODUCTION_FILE_STATUS,
  PRODUCTION_FILE_STATUS_LABELS,
  getFileNameFromUrl,
} from "./constants";
import { getOrderFiles } from "./orderAssets";

export const normalizeProductionFile = (file, index = 0) => {
  if (!file) return null;

  if (typeof file === "string") {
    return {
      id: `legacy-${index}`,
      url: file,
      filename: getFileNameFromUrl(file),
      production_area_code: null,
      status: PRODUCTION_FILE_STATUS.PENDING,
      isLegacy: true,
    };
  }

  const url = file.url || file.file_url || file.order_file_url;
  if (!url) return null;

  return {
    id: file.id || `${url}-${index}`,
    url,
    filename: file.filename || file.name || getFileNameFromUrl(url),
    public_label: file.public_label || null,
    design_asset_role: file.design_asset_role || null,
    production_area_code: file.production_area_code || null,
    print_type: file.print_type || null,
    person_name: file.person_name || "",
    material_names: Array.isArray(file.material_names) ? file.material_names.filter(Boolean) : [],
    termination_name: file.termination_name || null,
    status: file.status || PRODUCTION_FILE_STATUS.PENDING,
    assigned_to: file.assigned_to || null,
    updated_at: file.updated_at || null,
    completed_at: file.completed_at || null,
    isLegacy: false,
  };
};

export const getProductionFiles = (order) => {
  const productionFiles = Array.isArray(order?.order_production_files)
    ? order.order_production_files.map(normalizeProductionFile).filter(Boolean)
    : [];

  const files = productionFiles.length > 0
    ? productionFiles
    : getOrderFiles(order).map(normalizeProductionFile).filter(Boolean);
  const isDesignerOrigin = Boolean(order?.designer_id && order.created_by === order.designer_id);
  return files.filter((file) => (
    file.design_asset_role !== "reference"
    && !(isDesignerOrigin && !file.design_asset_role)
  ));
};

export const getProductionFileStatusLabel = (status) => (
  PRODUCTION_FILE_STATUS_LABELS[status] || "Pendiente"
);

