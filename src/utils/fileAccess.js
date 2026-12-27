import { adminApiFetch } from "./adminApi";
import { getFileNameFromUrl } from "./constants";
import { isR2OrderAssetUrl, isSupabaseOrderAssetRef } from "./uploadOrderAsset";

export const getDownloadUrl = (url, fileName) => {
  if (!url) return "";
  if (isR2OrderAssetUrl(url)) return url;
  const name = fileName || getFileNameFromUrl(url);
  return url.includes("?") ? `${url}&download=${encodeURIComponent(name)}` : `${url}?download=${encodeURIComponent(name)}`;
};

export const requiresOrderAssetGateway = (url = "") => (
  isR2OrderAssetUrl(url)
  || isSupabaseOrderAssetRef(url)
  || /\/storage\/v1\/object\/(?:public|sign|authenticated)\//.test(url)
);

export const resolveOrderAssetUrl = async (url, options = {}) => {
  if (!url) return "";
  const { expiresIn = 600, download = false, fileName = "", variant = "original" } = typeof options === "number"
    ? { expiresIn: options }
    : options;
  if (!requiresOrderAssetGateway(url)) return url;

  const { response, result } = await adminApiFetch("/api/files", {
    action: "resolve-download",
    assetRef: url,
    expiresIn,
    download,
    ...(download && fileName ? { downloadName: fileName } : {}),
    ...(variant === "preview" ? { variant: "preview" } : {}),
  });
  if (!response.ok) {
    throw new Error(result?.error || "No se pudo generar el enlace temporal del archivo.");
  }

  return result?.url || "";
};

// The link answers with the file as an attachment, so nothing is shown and the page stays: no empty tab while it is prepared.
const FRAME_LIFE_MS = 120_000;
function startDownload(url) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = url;
  document.body.append(frame);
  setTimeout(() => frame.remove(), FRAME_LIFE_MS);
}

export const openOrderAssetUrl = async ({ url, fileName, download = false }) => {
  const needsGateway = requiresOrderAssetGateway(url);
  if (download && needsGateway) {
    const resolvedUrl = await resolveOrderAssetUrl(url, { download, fileName });
    if (!resolvedUrl) throw new Error("No se pudo descargar el archivo.");
    startDownload(resolvedUrl);
    return;
  }

  const destination = needsGateway ? window.open("", "_blank") : null;
  if (destination) {
    try {
      destination.opener = null;
    } catch {
      // Some browser window proxies do not permit changing opener directly.
    }
  }

  try {
    const resolvedUrl = await resolveOrderAssetUrl(url);
    if (!resolvedUrl) throw new Error("No se pudo abrir el archivo.");

    if (destination) {
      destination.location.assign(resolvedUrl);
      return;
    }

    window.open(download ? getDownloadUrl(resolvedUrl, fileName) : resolvedUrl, "_blank", "noopener,noreferrer");
  } catch (error) {
    destination?.close();
    throw error;
  }
};
