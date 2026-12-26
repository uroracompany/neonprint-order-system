import {
  ORDER_STATUS,
  PRODUCTION_AREA_LABELS,
  PRODUCTION_FILE_STATUS,
  PRODUCTION_FILE_STATUS_LABELS,
  getFileNameFromUrl,
  getProductionAreaForRole,
  isOrderStatusIn,
  toDisplayDate,
} from "./constants";
import { getOrderFiles } from "./orderAssets";
import { getOrderDeadlineState } from "./orderDeadline";
import { getNow } from "./serverTime";

// Same short code Caja and Entrega show, so everyone names the order the same way.
export const getProductionOrderCode = (order) => `#${String(order?.id || "").slice(0, 8).toUpperCase() || "---"}`;

// Delivery date for Production cards and table: date-only value, overdue and
// due-today states from the shared deadline rule.
export const getProductionDeliveryInfo = (order, now = getNow()) => {
  const { deliveryDate, today, daysOverdue } = getOrderDeadlineState(order, now);
  if (!deliveryDate) return { label: "Sin fecha de entrega", tone: "none", note: "" };

  const sameYear = today ? deliveryDate.slice(0, 4) === today.slice(0, 4) : true;
  const label = toDisplayDate(deliveryDate).toLocaleDateString("es-DO", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).replace(/\.$/, "");
  const isClosed = isOrderStatusIn(order?.status, [ORDER_STATUS.IN_DELIVERED, ORDER_STATUS.CANCELLED]);

  if (daysOverdue > 0) {
    return { label, tone: "overdue", note: `Atrasada · ${daysOverdue} ${daysOverdue === 1 ? "día" : "días"}` };
  }
  if (!isClosed && deliveryDate === today) return { label, tone: "today", note: "Entrega hoy" };
  return { label, tone: "ok", note: "" };
};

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

export const normalizeProductionAssignment = (assignment) => {
  if (!assignment?.order_id || !assignment?.production_area_code || !assignment?.assigned_to) {
    return null;
  }

  return {
    id: assignment.id || `${assignment.order_id}-${assignment.production_area_code}`,
    order_id: assignment.order_id,
    production_area_code: assignment.production_area_code,
    assigned_to: assignment.assigned_to,
    assigned_by: assignment.assigned_by || null,
    updated_at: assignment.updated_at || null,
  };
};

export const getProductionAssignments = (order) => (
  Array.isArray(order?.order_production_assignments)
    ? order.order_production_assignments.map(normalizeProductionAssignment).filter(Boolean)
    : []
);

export const normalizeProductionArchive = (archive) => {
  if (!archive?.order_id || !archive?.user_id) return null;

  return {
    order_id: archive.order_id,
    user_id: archive.user_id,
    archived_at: archive.archived_at || null,
  };
};

export const getProductionUserArchives = (order) => (
  Array.isArray(order?.order_production_user_archives)
    ? order.order_production_user_archives.map(normalizeProductionArchive).filter(Boolean)
    : []
);

export const isProductionOrderArchivedForUser = (order, userId) => (
  Boolean(userId && getProductionUserArchives(order).some((archive) => archive.user_id === userId))
);

export const filterProductionOrdersByArchiveState = (orders, userId, archiveState = "active") => (
  (orders || []).filter((order) => {
    const isArchived = isProductionOrderArchivedForUser(order, userId);
    return archiveState === "archived" ? isArchived : !isArchived;
  })
);

export const getProductionAssignmentForRole = (order, role) => {
  const areaCode = getProductionAreaForRole(role);
  if (!areaCode) return null;

  return getProductionAssignments(order)
    .find((assignment) => assignment.production_area_code === areaCode) || null;
};

export const isOrderAssignedToProductionRole = (order, role, userId) => {
  if (!userId) return false;
  const areaFiles = filterProductionFilesForRole(order, role);
  // A transferred file has an explicit operational owner. Do not let the
  // original area assignment keep the former owner responsible for it.
  if (areaFiles.some((file) => file.assigned_to)) {
    return areaFiles.some((file) => file.assigned_to === userId);
  }
  const assignment = getProductionAssignmentForRole(order, role);
  return Boolean(assignment && assignment.assigned_to === userId);
};

export const filterProductionFilesForRole = (orderOrFiles, role, userId = null) => {
  const areaCode = getProductionAreaForRole(role);
  if (!areaCode) return [];

  const files = Array.isArray(orderOrFiles) ? orderOrFiles : getProductionFiles(orderOrFiles);
  const areaFiles = files.filter((file) => file.design_asset_role !== "reference" && file.production_area_code === areaCode);
  if (!userId) return areaFiles;

  const assignment = Array.isArray(orderOrFiles)
    ? null
    : getProductionAssignmentForRole(orderOrFiles, role);

  return areaFiles.filter((file) => (
    file.assigned_to
      ? file.assigned_to === userId
      : assignment?.assigned_to === userId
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

export const isOrderParticipatingInProductionRole = (order, role, userId) => {
  return filterProductionFilesForRole(order, role, userId).length > 0;
};

export const filterProductionOrdersForRoleParticipation = (orders, role, userId) => {
  const areaCode = getProductionAreaForRole(role);
  if (!areaCode) return orders || [];

  return (orders || []).filter((order) => (
    isOrderParticipatingInProductionRole(order, role, userId)
  ));
};

export const getProductionFileStatusLabel = (status) => (
  PRODUCTION_FILE_STATUS_LABELS[status] || "Pendiente"
);

export const getProductionFileAreaLabel = (areaCode) => (
  PRODUCTION_AREA_LABELS[areaCode] || "Sin clasificar"
);

// Who works on the order, as far as the viewer can see. Ownership lives on
// each production file (transfers move it there) and falls back to the area
// assignment; the legacy orders.production_id column is not used. RLS only
// returns a producer's own rows, so a producer sees their own share.
export const getProductionCardAssignees = (order, currentUserId = null) => {
  const assignments = getProductionAssignments(order);
  const files = getProductionFiles(order).filter((file) => !file.isLegacy && file.production_area_code);
  const assignees = new Map();
  const addAssignee = (areaCode, userId) => {
    if (!areaCode || !userId) return;
    const key = `${areaCode}:${userId}`;
    if (assignees.has(key)) return;
    assignees.set(key, {
      areaCode,
      areaLabel: getProductionFileAreaLabel(areaCode),
      userId,
      isCurrentUser: Boolean(currentUserId && userId === currentUserId),
    });
  };

  files.forEach((file) => {
    const areaAssignment = assignments.find((assignment) => assignment.production_area_code === file.production_area_code);
    addAssignee(file.production_area_code, file.assigned_to || areaAssignment?.assigned_to);
  });
  if (files.length === 0) {
    assignments.forEach((assignment) => addAssignee(assignment.production_area_code, assignment.assigned_to));
  }

  return [...assignees.values()].sort((left, right) => (
    Number(right.isCurrentUser) - Number(left.isCurrentUser)
    || left.areaLabel.localeCompare(right.areaLabel, "es")
  ));
};

export const getProductionSummary = (files) => {
  const summary = {
    total: 0,
    classified: 0,
    pending: 0,
    in_production: 0,
    in_termination: 0,
    completed: 0,
  };

  (files || []).forEach((file) => {
    summary.total += 1;
    if (file.production_area_code) summary.classified += 1;
    const status = file.status || PRODUCTION_FILE_STATUS.PENDING;
    if (Object.prototype.hasOwnProperty.call(summary, status)) {
      summary[status] += 1;
    }
  });

  return summary;
};

export const getNextProductionFileStatus = (status) => {
  if (status === PRODUCTION_FILE_STATUS.IN_TERMINATION) return PRODUCTION_FILE_STATUS.COMPLETED;
  if (status === PRODUCTION_FILE_STATUS.COMPLETED) return null;
  return PRODUCTION_FILE_STATUS.IN_TERMINATION;
};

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
