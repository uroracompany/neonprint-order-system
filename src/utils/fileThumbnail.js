import { renderPdfFirstPage } from "./pdfRender";
import { isR2OrderAssetUrl } from "./uploadOrderAsset";

export const THUMBNAIL_WIDTH = 320;
export const LQIP_WIDTH = 24;
export const MAX_THUMBNAIL_DATA_URL_LENGTH = 80_000;
const MAX_LQIP_DATA_URL_LENGTH = 2_500;
const MAX_INPUT_BYTES = 80 * 1024 * 1024;
const TIMEOUT_MS = 8_000;
export const MAX_REMOTE_THUMBNAIL_BYTES = 25 * 1024 * 1024;

/**
 * Building a thumbnail from a stored file downloads the whole original, which is not worth it for a large one.
 * When the size is unknown, R2 storage means large: hybrid storage only sends big files there (ADR-0002).
 */
export const isTooLargeForRemoteThumbnail = ({ url, sizeBytes }) => {
  const size = Number(sizeBytes);
  return size > 0 ? size >= MAX_REMOTE_THUMBNAIL_BYTES : isR2OrderAssetUrl(url || "");
};

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp", "svg"]);
// .ai files saved with "PDF compatibility" open as PDF; when they do not, rendering fails and we return null.
const PDF_EXTENSIONS = new Set(["pdf", "ai"]);

const getExtension = (name = "") => String(name).split(/[?#]/, 1)[0].split(".").pop().toLowerCase();

export const getThumbnailKind = (name = "", type = "") => {
  const ext = getExtension(name);
  const mime = String(type || "").toLowerCase();
  if (PDF_EXTENSIONS.has(ext) || mime === "application/pdf") return "pdf";
  if (IMAGE_EXTENSIONS.has(ext) || /^image\/(png|jpe?g|webp|gif|avif|bmp|svg\+xml)$/.test(mime)) return "image";
  return "unsupported";
};

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("thumbnail timeout")), ms);
  promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
});

const loadDrawable = async (blob) => {
  try {
    const bitmap = await createImageBitmap(blob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close?.() };
  } catch {
    // SVG and a few formats are not accepted by createImageBitmap; fall back to <img>.
    const objectUrl = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.decoding = "async";
      image.src = objectUrl;
      await image.decode();
      return {
        source: image,
        width: image.naturalWidth || 300,
        height: image.naturalHeight || 150,
        release: () => URL.revokeObjectURL(objectUrl),
      };
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }
};

const scaleToDataUrl = (source, sourceWidth, sourceHeight, targetWidth, quality) => {
  const ratio = Math.min(1, targetWidth / sourceWidth);
  const width = Math.max(1, Math.round(sourceWidth * ratio));
  const height = Math.max(1, Math.round(sourceHeight * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL("image/webp", quality), width, height };
};

const encode = (source, sourceWidth, sourceHeight) => {
  // Try progressively smaller encodings until the result fits the storage cap.
  for (const [targetWidth, quality] of [[THUMBNAIL_WIDTH, 0.8], [240, 0.7], [160, 0.6]]) {
    const result = scaleToDataUrl(source, sourceWidth, sourceHeight, targetWidth, quality);
    if (result.dataUrl.startsWith("data:image/webp;base64,") && result.dataUrl.length <= MAX_THUMBNAIL_DATA_URL_LENGTH) {
      const lqip = scaleToDataUrl(source, sourceWidth, sourceHeight, LQIP_WIDTH, 0.5).dataUrl;
      return {
        dataUrl: result.dataUrl,
        lqip: lqip.length <= MAX_LQIP_DATA_URL_LENGTH ? lqip : null,
        width: result.width,
        height: result.height,
      };
    }
  }
  return null;
};

const build = async (blob, name) => {
  const kind = getThumbnailKind(name, blob.type);
  if (kind === "unsupported" || blob.size > MAX_INPUT_BYTES) return null;
  if (kind === "pdf") {
    const canvas = await renderPdfFirstPage(await blob.arrayBuffer(), THUMBNAIL_WIDTH * 2);
    return encode(canvas, canvas.width, canvas.height);
  }
  const drawable = await loadDrawable(blob);
  try {
    return encode(drawable.source, drawable.width, drawable.height);
  } finally {
    drawable.release();
  }
};

/**
 * Builds a small WebP thumbnail (+ tiny blur placeholder) from a local File/Blob.
 * Resolves to `{ dataUrl, lqip, width, height }`, or `null` when the format cannot
 * be rendered in the browser or something fails. Never rejects.
 */
export async function createFileThumbnail(blob, name = blob?.name || "") {
  if (!blob) return null;
  try {
    return await withTimeout(build(blob, name), TIMEOUT_MS);
  } catch {
    return null;
  }
}

/** Downloads an already-signed original URL and builds its thumbnail (used to backfill old files). */
export async function createThumbnailFromUrl(url, name) {
  if (!url || getThumbnailKind(name) === "unsupported") return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_INPUT_BYTES) return null;
    return await createFileThumbnail(await response.blob(), name);
  } catch {
    return null;
  }
}
