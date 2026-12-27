import { createHash } from "node:crypto";
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { loadSharp } from "./lazy-sharp.js";

const MB = 1024 * 1024;
const MAX_SOURCE_BYTES = 200 * MB;
const MAX_SOURCE_PIXELS = 100_000_000;
const MAX_PREVIEW_BYTES = 8 * MB;
const PREVIEW_SIZE = 1600;
const ORDER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RASTER_EXTENSIONS = new Set(["avif", "gif", "heic", "heif", "jpg", "jpeg", "png", "tif", "tiff", "webp"]);
const RASTER_CONTENT_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/tiff",
  "image/webp",
]);

export const isCanonicalOrderAssetObjectKey = ({ orderId, objectKey } = {}) => {
  const normalizedOrderId = String(orderId || "");
  let normalizedObjectKey = String(objectKey || "");

  if (!normalizedOrderId || !normalizedObjectKey) return false;

  while (true) {
    const segments = normalizedObjectKey.split("/");
    if (
      normalizedObjectKey.includes("\\")
      || segments.length < 3
      || segments.some((segment) => !segment || segment === "." || segment === "..")
      || segments[0] !== "orders"
      || segments[1] !== normalizedOrderId
    ) {
      return false;
    }

    if (!/%[0-9a-f]{2}/i.test(normalizedObjectKey)) return true;

    try {
      const decodedObjectKey = decodeURIComponent(normalizedObjectKey);
      if (decodedObjectKey === normalizedObjectKey) return true;
      normalizedObjectKey = decodedObjectKey;
    } catch {
      return false;
    }
  }
};

export const isDesignerPreviewableRaster = (fileRecord = {}) => {
  const extension = String(fileRecord.original_filename || fileRecord.object_key || "")
    .split(/[?#]/, 1)[0]
    .split(".")
    .pop()
    .toLowerCase();
  const contentType = String(fileRecord.content_type || "").split(";", 1)[0].trim().toLowerCase();
  const orderId = String(fileRecord.order_id || "");
  const objectKey = String(fileRecord.object_key || "");

  return ORDER_ID_PATTERN.test(orderId)
    && ["supabase", "r2"].includes(fileRecord.provider)
    && Boolean(fileRecord.bucket)
    && isCanonicalOrderAssetObjectKey({ orderId, objectKey })
    && ["design", "reference", "preview"].includes(fileRecord.category)
    && RASTER_EXTENSIONS.has(extension)
    && RASTER_CONTENT_TYPES.has(contentType);
};

export const isDesignerBrowserPdf = (fileRecord = {}) => {
  const contentType = String(fileRecord.content_type || "").split(";", 1)[0].trim().toLowerCase();
  const fileName = String(fileRecord.original_filename || fileRecord.object_key || "");
  const orderId = String(fileRecord.order_id || "");
  const objectKey = String(fileRecord.object_key || "");

  return ORDER_ID_PATTERN.test(orderId)
    && ["supabase", "r2"].includes(fileRecord.provider)
    && Boolean(fileRecord.bucket)
    && isCanonicalOrderAssetObjectKey({ orderId, objectKey })
    && ["design", "reference"].includes(fileRecord.category)
    && (contentType === "application/pdf" || /\.pdf$/i.test(fileName));
};

export const getDesignerPreviewObjectPath = ({ orderId, provider, bucket, objectKey } = {}) => {
  const normalizedOrderId = String(orderId || "");
  const normalizedProvider = String(provider || "");
  const normalizedBucket = String(bucket || "");
  const normalizedObjectKey = String(objectKey || "");

  if (
    !ORDER_ID_PATTERN.test(normalizedOrderId)
    || !["supabase", "r2"].includes(normalizedProvider)
    || !normalizedBucket
    || !isCanonicalOrderAssetObjectKey({ orderId: normalizedOrderId, objectKey: normalizedObjectKey })
  ) {
    return null;
  }

  const sourceId = `${normalizedProvider}\n${normalizedBucket}\n${normalizedObjectKey}`;
  const digest = createHash("sha256").update(sourceId).digest("hex");
  return `orders/${normalizedOrderId}/preview-cache/${digest}.webp`;
};

export const isDesignerPreviewObjectPath = ({ orderId, objectKey } = {}) => (
  ORDER_ID_PATTERN.test(String(orderId || ""))
  && new RegExp(`^orders/${orderId}/preview-cache/[a-f0-9]{64}\\.webp$`, "i").test(String(objectKey || ""))
);

export const createDesignerPreviewBuffer = async (response, { signal } = {}) => {
  const sharp = await loadSharp();
  if (!response?.ok || !response.body) {
    throw new Error("No se pudo leer el archivo de origen para crear la vista previa.");
  }

  const contentLength = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_SOURCE_BYTES) {
    const error = new Error("El archivo excede el límite de procesamiento de vista previa.");
    error.code = "PREVIEW_SOURCE_TOO_LARGE";
    await response.body.cancel().catch(() => {});
    throw error;
  }

  let sourceBytes = 0;
  let previewBytes = 0;
  const chunks = [];
  const sourceLimit = new Transform({
    transform(chunk, encoding, callback) {
      sourceBytes += chunk.length;
      if (sourceBytes > MAX_SOURCE_BYTES) {
        const error = new Error("El archivo excede el límite de procesamiento de vista previa.");
        error.code = "PREVIEW_SOURCE_TOO_LARGE";
        callback(error);
        return;
      }
      callback(null, chunk);
    },
  });
  const previewSink = new Writable({
    write(chunk, encoding, callback) {
      previewBytes += chunk.length;
      if (previewBytes > MAX_PREVIEW_BYTES) {
        const error = new Error("La variante de vista previa excede el tamaño permitido.");
        error.code = "PREVIEW_OUTPUT_TOO_LARGE";
        callback(error);
        return;
      }
      chunks.push(chunk);
      callback();
    },
  });
  const converter = sharp({
    failOn: "warning",
    limitInputPixels: MAX_SOURCE_PIXELS,
    page: 0,
    pages: 1,
  })
    .rotate()
    .resize(PREVIEW_SIZE, PREVIEW_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82, effort: 4 });

  await pipeline(Readable.fromWeb(response.body), sourceLimit, converter, previewSink, { signal });
  return Buffer.concat(chunks, previewBytes);
};
