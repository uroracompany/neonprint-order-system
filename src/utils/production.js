import {
  PRODUCTION_AREA_LABELS,
  PRODUCTION_FILE_STATUS,
  PRODUCTION_FILE_STATUS_LABELS,
  getFileNameFromUrl,
} from "./constants";
import { getOrderFiles } from "./orderAssets";

export const isProductionFileDetailsComplete = ({
  publicLabel,
  areaCode,
} = {}) => (
  typeof publicLabel === "string"
  && Boolean(publicLabel.trim())
  && typeof areaCode === "string"
  && Boolean(areaCode.trim())
);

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

export const getParticipatingProductionAreaCodes = (orderOrFiles) => {
  const files = Array.isArray(orderOrFiles) ? orderOrFiles : getProductionFiles(orderOrFiles);
  return [...new Set(files
    .map((file) => file.production_area_code)
    .filter(Boolean))];
};

export const hasUnclassifiedProductionFiles = (orderOrFiles) => {
  const files = Array.isArray(orderOrFiles) ? orderOrFiles : getProductionFiles(orderOrFiles);
  return files.some((file) => !file.production_area_code);
};

export const getProductionFileStatusLabel = (status) => (
  PRODUCTION_FILE_STATUS_LABELS[status] || "Pendiente"
);

export const buildProductionFileRows = ({ orderId, urls, files, areaCodes, publicLabels, materialNames, terminationNames, userId }) => (
  (urls || []).map((url, index) => ({
    order_id: orderId,
    url,
    filename: files?.[index]?.name || getFileNameFromUrl(url),
    public_label: String(publicLabels?.[index] || "").trim() || null,
    production_area_code: areaCodes?.[index] || null,
    material_names: Array.from(new Set((materialNames?.[index] || []).map((name) => String(name || "").trim()).filter(Boolean))),
    termination_name: String(terminationNames?.[index] || "").trim() || null,
    status: PRODUCTION_FILE_STATUS.PENDING,
    created_by: userId || null,
    updated_by: userId || null,
  }))
);

export const buildProductionCatalogs = (materials = [], terminations = []) => {
  const byArea = { materials: {}, terminations: {} };

  materials.forEach((item) => {
    const area = String(item?.production_area_code || "").trim();
    const name = String(item?.name || "").trim();
    if (!area || !name) return;
    byArea.materials[area] = [...(byArea.materials[area] || []), name];
  });
  terminations.forEach((item) => {
    const area = String(item?.production_area_code || "").trim();
    const name = String(item?.name || "").trim();
    if (!area || !name) return;
    byArea.terminations[area] = [...(byArea.terminations[area] || []), name];
  });

  Object.values(byArea.materials).forEach((items) => items.sort((a, b) => a.localeCompare(b, "es")));
  Object.values(byArea.terminations).forEach((items) => items.sort((a, b) => a.localeCompare(b, "es")));
  return byArea;
};
