const IMAGE_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/tiff",
  "image/webp",
]);
const IMAGE_EXTENSIONS = /\.(avif|gif|heic|heif|jpe?g|png|tif|tiff|webp)$/i;

export const getDesignerPreviewKind = (asset = {}) => {
  const type = String(asset.type || "").toLowerCase();
  const name = String(asset.name || "");
  if (type === "image" || IMAGE_TYPES.has(type) || IMAGE_EXTENSIONS.test(name)) return "image";
  if (type === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  return "unsupported";
};
