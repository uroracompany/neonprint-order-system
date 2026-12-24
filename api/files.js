import {
  handleInitiateFileUpload,
  handleImportRemoteFile,
  handleFileDownloadUrl,
  handleCompleteFileUpload,
  handleResolveOrderAssetDownload,
} from "../server/storage-gateway.js";
import { rateLimit } from "../server/rateLimit.js";

const ACTIONS = {
  "initiate-upload": handleInitiateFileUpload,
  "import-url": handleImportRemoteFile,
  "download-url": handleFileDownloadUrl,
  "resolve-download": handleResolveOrderAssetDownload,
  "complete-upload": handleCompleteFileUpload,
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido." });
  }

  // Opening files only reads, and everyone in the shop shares one address: its limit is higher than the uploads' one.
  const maxRequests = req.body?.action === "resolve-download" ? 120 : 20;
  const { allowed, retryAfter } = rateLimit(req, { maxRequests, scope: "file-actions" });
  if (!allowed) {
    return res.status(429).json({ error: `Demasiadas solicitudes. Intente de nuevo en ${retryAfter} segundos.` });
  }

  const { action, ...payload } = req.body || {};
  const handle = ACTIONS[action];
  if (!handle) {
    return res.status(400).json({ error: `Acción no válida: ${action}` });
  }

  const result = await handle(payload, {
    ...process.env,
    authHeader: req.headers.authorization || "",
  });
  return res.status(result.status).json(result.body);
}
