const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "heic", "heif"]);
const PAYMENT_RECEIPT_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const PAYMENT_RECEIPT_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/tiff",
]);

const ATTACHMENT_EXTENSIONS = new Set([
  ...IMAGE_EXTENSIONS,
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "zip",
  "rar",
  "txt",
  "csv",
  "ai",
  "eps",
  "psd",
  "tif",
  "tiff",
  "pdt",
]);

const ATTACHMENT_MIME_TYPES = new Set([
  ...IMAGE_MIME_TYPES,
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
  "application/x-zip-compressed",
  "application/vnd.rar",
  "application/x-rar-compressed",
  "text/plain",
  "text/csv",
  "application/postscript",
  "application/illustrator",
  "application/vnd.adobe.illustrator",
  "image/vnd.adobe.photoshop",
]);

const INVISIBLE_EMAIL_CHARS = /[\u200B-\u200D\u2060\uFEFF]/g;
const EDGE_EMAIL_SPACES = /^[\s\u00A0]+|[\s\u00A0]+$/g;

export const FILE_UPLOAD_ACCEPT = {
  image: ".png,.jpg,.jpeg,.webp,.gif,.heic,.heif,image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif",
  attachment: [
    ".pdf",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".zip",
    ".rar",
    ".txt",
    ".csv",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".heic",
    ".heif",
    ".ai",
    ".eps",
    ".psd",
    ".tif",
    ".tiff",
    ".pdt",
  ].join(","),
};

// The name of a file inside a sentence or a title: when it is long only its beginning and its end stay, with the extension. In a
// row or a card the styles cut it to the room there is.
const NAME_END = 14;
export function shortenFileName(name, max = 60) {
  const letters = Array.from(String(name || "").trim());
  if (letters.length <= max) return letters.join("");
  return `${letters.slice(0, max - NAME_END - 1).join("").trimEnd()}…${letters.slice(-NAME_END).join("").trimStart()}`;
}

export const getFileExtension = (name = "") => {
  const cleanName = String(name || "").split("?")[0].split("#")[0];
  const lastDot = cleanName.lastIndexOf(".");
  return lastDot >= 0 ? cleanName.slice(lastDot + 1).toLowerCase() : "";
};

export const isAllowedImageFile = (file) => {
  const extension = getFileExtension(file?.name);
  const type = String(file?.type || "").toLowerCase();
  return IMAGE_EXTENSIONS.has(extension) && (!type || type === "application/octet-stream" || IMAGE_MIME_TYPES.has(type));
};

export const isAllowedAttachmentFile = (file) => {
  const extension = getFileExtension(file?.name);
  const type = String(file?.type || "").toLowerCase();
  return ATTACHMENT_EXTENSIONS.has(extension) && (!type || type === "application/octet-stream" || ATTACHMENT_MIME_TYPES.has(type));
};

export const getAcceptForMode = (mode = "attachment") => (
  mode === "image" ? FILE_UPLOAD_ACCEPT.image : FILE_UPLOAD_ACCEPT.attachment
);

export const getFileModeError = (file, mode = "attachment") => {
  if (!file) return "No se selecciono ningun archivo.";
  if (mode === "image") {
    return isAllowedImageFile(file)
      ? null
      : `"${shortenFileName(file.name)}" no es una imagen permitida. Usa PNG, JPG, JPEG, WebP, GIF, HEIC o HEIF.`;
  }
  return isAllowedAttachmentFile(file)
    ? null
    : `"${shortenFileName(file.name)}" no es un adjunto permitido. Usa documentos, ZIP/RAR, TXT/CSV, imágenes o formatos de diseño.`;
};

export const validateFilesForMode = (files, { mode = "attachment", multiple = false, maxFiles, existingCount = 0 } = {}) => {
  const selectedFiles = Array.from(files || []);
  if (!selectedFiles.length) {
    return { valid: false, files: [], error: "No se selecciono ningun archivo." };
  }

  const acceptedFiles = multiple ? selectedFiles : selectedFiles.slice(0, 1);
  const typeError = acceptedFiles.map((file) => getFileModeError(file, mode)).find(Boolean);
  if (typeError) return { valid: false, files: [], error: typeError };

  if (Number.isFinite(maxFiles) && existingCount + acceptedFiles.length > maxFiles) {
    const remaining = Math.max(0, maxFiles - existingCount);
    return {
      valid: false,
      files: [],
      error: remaining > 0
        ? `Solo puedes agregar ${remaining} archivo(s) mas.`
        : `Ya alcanzaste el limite de ${maxFiles} archivo(s).`,
    };
  }

  return { valid: true, files: acceptedFiles, error: null };
};

export const normalizeEmailForAuth = (value) => (
  String(value || "").replace(INVISIBLE_EMAIL_CHARS, "").replace(EDGE_EMAIL_SPACES, "")
);

export const getUploadPolicyForBucket = ({ bucket, category }) => {
  const normalizedBucket = String(bucket || "").trim();
  const normalizedCategory = String(category || "").trim().toLowerCase();

  if (normalizedBucket === "order-previews" || normalizedBucket === "payment-invoice") return "image";
  if (["preview", "payment"].includes(normalizedCategory)) return "image";
  if (normalizedBucket === "order-docs") return "attachment";
  if (normalizedCategory === "reference") return "image";
  if (normalizedCategory === "design") return "attachment";
  return null;
};

export const validateUploadPolicy = ({ bucket, category, fileName, contentType }) => {
  const mode = getUploadPolicyForBucket({ bucket, category });
  if (!mode) return { valid: false, error: `Bucket o categoria no permitida: ${bucket || "sin bucket"}.` };

  const extension = getFileExtension(fileName);
  const type = String(contentType || "").toLowerCase();
  const payment = String(bucket || "").trim() === "payment-invoice" || String(category || "").trim().toLowerCase() === "payment";
  const validExtension = payment ? PAYMENT_RECEIPT_EXTENSIONS.has(extension) : mode === "image" ? IMAGE_EXTENSIONS.has(extension) : ATTACHMENT_EXTENSIONS.has(extension);
  const validMime = payment
    ? PAYMENT_RECEIPT_MIME_TYPES.has(type)
    : mode === "image"
      ? IMAGE_MIME_TYPES.has(type)
      : (extension === "pdt" && type === "application/octet-stream" && String(bucket || "").trim() === "order-docs") || ATTACHMENT_MIME_TYPES.has(type);

  // The gateway only accepts a declared MIME type from its allow-list. This
  // prevents an executable/HTML payload from being uploaded under a familiar
  // filename and avoids accepting active SVG content.
  if (!validExtension || !validMime || type === "image/svg+xml") {
    return { valid: false, error: "El nombre o tipo declarado del archivo no esta permitido para este destino." };
  }

  return { valid: true, mode };
};
