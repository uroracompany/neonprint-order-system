// The files a designer works with, whichever way each order stored them, and how many are ready for Control de caja.
import { supabase } from "../../supabaseClient";
import { getFileNameFromUrl, getPrintTypes } from "./constants";

const parseOrderFileUrls = (value) => {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    const values = Array.isArray(parsed) ? parsed : [parsed];
    return values
      .map((item) => (typeof item === "string" ? item : item?.url))
      .filter(Boolean);
  } catch {
    return String(value)
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
};

const getOrderFileAssetRef = (file) => {
  if (!file?.provider || !file?.bucket || !file?.object_key) return "";
  return `${file.provider === "r2" ? "r2" : "supabase"}://${file.bucket}/${file.object_key}`;
};

/** What Producción uploaded to show what is wrong with a file: [{ id, url, name }]. */
export const getProblemFiles = (order, productionFile) => (productionFile?.problem ? productionFile.problem_file_ids || [] : [])
  .map((id) => (order.order_files || []).find((file) => file.id === id && !file.deleted_at))
  .filter(Boolean)
  .map((file) => ({ id: file.id, url: getOrderFileAssetRef(file), name: file.original_filename }));

const getCanonicalDesignerFileForUrl = (url, order) => {
  const raw = String(url || "").trim();
  if (!raw || !order?.id) return null;
  const catalog = (order.order_files || []).filter((file) => file?.order_id === order.id
    && file.status === "uploaded" && !file.deleted_at
    && ["design", "production"].includes(file.category)
    && (file.provider === "r2" || file.bucket === "order-docs")
    && String(file.object_key || "").startsWith(`orders/${order.id}/`));
  let bucket = "", objectKey = "";
  const storedRef = raw.match(/^(?:r2|supabase):\/\/([^/]+)\/(.+)$/);
  if (storedRef) {
    [, bucket, objectKey] = storedRef;
  } else {
    try {
      const parsed = new URL(raw);
      if (parsed.origin !== new URL(supabase.supabaseUrl).origin) return null;
      const objectUrl = parsed.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/);
      if (!objectUrl) return null;
      [, bucket, objectKey] = objectUrl;
      objectKey = decodeURIComponent(objectKey);
    } catch { return null; }
  }
  const record = catalog.find((file) => file.bucket === bucket && file.object_key === objectKey);
  return record ? { record, ref: getOrderFileAssetRef(record) } : null;
};

const getDesignerFileStableKey = (file) => [
  file?.url || getOrderFileAssetRef(file),
  file?.filename || file?.public_label || file?.original_filename,
  file?.id,
].map((value) => String(value || "").trim()).join("\u0000");
const sortDesignerFilesByStableKey = (files) => (
  [...files].sort((left, right) => (
    getDesignerFileStableKey(left).localeCompare(getDesignerFileStableKey(right))
  ))
);

const getDesignerFilesFromOrder = (order) => {
  const seenUrls = new Map();
  const files = [];
  const addFile = (url, name, referenceName = "", sourceFile = null) => {
    const normalizedUrl = String(url || "").trim();
    if (!normalizedUrl) return;

    const existingIndex = seenUrls.get(normalizedUrl);
    if (existingIndex !== undefined) {
      const existing = files[existingIndex];
      const configuredReference = String(referenceName || "").trim();
      if (configuredReference) existing.referenceName = configuredReference;
      const physicalFileName = sourceFile?.filename || sourceFile?.original_filename;
      if (physicalFileName) existing.name = physicalFileName;
      return;
    }

    seenUrls.set(normalizedUrl, files.length);
    files.push({
      name: String(name || "").trim() || getFileNameFromUrl(normalizedUrl),
      url: normalizedUrl,
      referenceName: String(referenceName || "").trim(),
      orderFile: sourceFile?.category ? sourceFile : activeCatalogFiles.find((candidate) => getOrderFileAssetRef(candidate) === normalizedUrl) || null,
    });
  };

  const activeCatalogFiles = (order?.order_files || []).filter((file) => (
    file?.status === "uploaded" && !file.deleted_at
    && ["design", "production"].includes(file.category)
    && (file.provider === "r2" || file.bucket === "order-docs")
  ));
  const canonicalRefs = new Set(activeCatalogFiles.map(getOrderFileAssetRef).filter(Boolean));

  sortDesignerFilesByStableKey(order?.order_production_files || [])
    .filter((file) => file?.order_id === order?.id && file?.url && (
      canonicalRefs.has(file.url)
      || activeCatalogFiles.some((catalogFile) => catalogFile.id === file.order_file_id)
    ))
    .forEach((file) => addFile(file.url, file.filename || getFileNameFromUrl(file.url), file.public_label, file));

  sortDesignerFilesByStableKey(activeCatalogFiles)
    .forEach((file) => {
      const assetRef = getOrderFileAssetRef(file);
      addFile(assetRef, file.original_filename || getFileNameFromUrl(assetRef), file.public_label, file);
    });

  return files;
};

// Each file with its two records: the one of the storage (`orderFile`) and the one Producción works with
// (`productionFile`), which an upload that was cut halfway does not have.
export function getDesignerFileRecords(order) {
  const catalog = order?.order_files || [];
  const production = (order?.order_production_files || []).filter((row) => row?.id && row.order_id === order.id);
  return getDesignerFilesFromOrder(order).map(({ name, url, orderFile }) => ({
    name,
    url,
    orderFile: catalog.find((file) => file.status === "uploaded" && !file.deleted_at && getOrderFileAssetRef(file) === url) || orderFile,
    productionFile: production.find((row) => row.url === url) || null,
  }));
}

// Some areas make more than one thing, and then the file says which.
const hasPrintType = (row) => Boolean(row.print_type) || !getPrintTypes(row.production_area_code).length;

const isFileReady = (file, order) => {
  const row = (order.order_production_files || []).find((candidate) => candidate.order_id === order.id && candidate.url === file.url);
  return Boolean(
    String(row?.public_label || "").trim()
    && row.production_area_code
    && hasPrintType(row)
    && (order.order_production_assignments || []).some((assignment) => (
      assignment.production_area_code === row.production_area_code && assignment.assigned_to
    ))
  );
};

// `ready`: files with their name, area, type and person responsible. `unregistered`: files of an old order that the file
// catalogue does not know; they have to be uploaded again.
export function getDesignerFileProgress(order) {
  const files = getDesignerFilesFromOrder(order);
  return {
    total: files.length,
    ready: files.filter((file) => isFileReady(file, order)).length,
    unregistered: parseOrderFileUrls(order?.order_file_url).filter((url) => !getCanonicalDesignerFileForUrl(url, order)).length,
  };
}
