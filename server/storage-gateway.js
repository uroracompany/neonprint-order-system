import { createHmac, createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { loadSharp } from "./lazy-sharp.js";
import { createClient } from "@supabase/supabase-js";
import { readUnverifiedTokenSubject, requireAdmin } from "./auth-middleware.js";
import { getEnvValue, getSupabaseAdminEnv, internalError, jsonResponse } from "./admin-user-utils.js";
import { isAllowedImageFile, validateUploadPolicy } from "../src/utils/fileValidation.js";
import {
  createDesignerPreviewBuffer,
  getDesignerPreviewObjectPath,
  isCanonicalOrderAssetObjectKey,
  isDesignerPreviewObjectPath,
  isDesignerPreviewableRaster,
} from "./order-asset-preview.js";

const MB = 1024 * 1024;
const DEFAULT_R2_THRESHOLD_MB = 25;
const DEFAULT_SIGNED_URL_TTL = 60 * 10;
const MAX_IMPORTED_URL_BYTES = 4 * MB;
const R2_SCHEME = "r2://";
const SUPABASE_SCHEME = "supabase://";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ORDER_ASSIGNMENT_FIELDS = [
  "created_by",
  "seller_id",
  "designer_id",
  "quote_id",
  "production_id",
  "delivery_id",
];

const PRODUCER_AREA_BY_ROLE = {
  digital_producer: "digital",
  dtf_producer: "dtf",
  ploteo_producer: "ploteo",
};

const PREORDER_R2_ROLES = new Set(["admin", "seller", "semi_admin", "designer"]);
// Preserve the established explicit Sales safeguard while the more precise
// category/stage policy below is rolled out.  It gives callers the same clear
// response instead of silently broadening the historical quote restriction.
const SELLER_FILE_WRITE_BLOCKED_STATUSES = new Set(["in_Quote"]);
const ORDER_ASSET_BUCKETS = new Set(["order-docs", "order-previews", "payment-invoice"]);
const TERMINAL_ORDER_STATUSES = new Set(["in_Completed", "in_Delivered", "cancelled"]);
const SEMI_ADMIN_ASSET_MANAGE_STATUSES = new Set([
  "Pending", "pending", "in_Design", "In_Design", "in_Quote",
  "in_Production", "in_Termination", "in_Completed",
]);

const ORDER_FILE_BUCKET_LIMITS = {
  "order-docs": 200 * MB,
  "order-previews": 10 * MB,
  "payment-invoice": 10 * MB,
};

const IMAGE_EXTENSION_BY_TYPE = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
};

const PAYMENT_IMAGE_MAX_BYTES = 10 * MB;
const PAYMENT_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const normalizePaymentImageType = (value = "") => {
  const type = String(value || "").split(";", 1)[0].trim().toLowerCase();
  return type === "image/jpg" ? "image/jpeg" : type;
};

const PAYMENT_IMAGE_MAX_PIXELS = 12_000_000;
const PAYMENT_IMAGE_MAX_OUTPUT_BYTES = 48 * MB;
const PAYMENT_IMAGE_ERROR = "No se pudo verificar la imagen del comprobante. Usa PNG, JPG/JPEG, WebP o GIF de hasta 10 MB y 12 megapíxeles.";
const PAYMENT_FORMAT_TYPES = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

export const verifyPaymentReceiptBytes = async ({ bytes, declaredContentType } = {}) => {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const declared = normalizePaymentImageType(declaredContentType);
  if (!data.byteLength || data.byteLength > PAYMENT_IMAGE_MAX_BYTES || !PAYMENT_IMAGE_TYPES.has(declared)) {
    return { valid: false, error: PAYMENT_IMAGE_ERROR };
  }
  const sharp = await loadSharp();
  let decoder;
  try {
    decoder = sharp(data, { failOn: "warning", limitInputPixels: PAYMENT_IMAGE_MAX_PIXELS, page: 0, pages: 1 });
    const metadata = await decoder.metadata();
    const detected = PAYMENT_FORMAT_TYPES[metadata.format];
    if (!detected || detected !== declared) return { valid: false, error: PAYMENT_IMAGE_ERROR };
    // PNG output forces the entire first frame through the decoder. Metadata
    // and signatures alone cannot establish that compressed pixels are valid.
    const output = await decoder.ensureAlpha().png().toBuffer();
    if (output.byteLength > PAYMENT_IMAGE_MAX_OUTPUT_BYTES) return { valid: false, error: PAYMENT_IMAGE_ERROR };
    return { valid: true, contentType: detected };
  } catch {
    return { valid: false, error: PAYMENT_IMAGE_ERROR };
  } finally {
    decoder?.destroy();
  }
};

const encodeRfc3986 = (value) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

const normalizePath = (path = "") =>
  String(path || "")
    .split("/")
    .filter(Boolean)
    .map(encodeRfc3986)
    .join("/");

const hmac = (key, value, encoding) => createHmac("sha256", key).update(value).digest(encoding);
const sha256Hex = (value) => createHash("sha256").update(value).digest("hex");

const getSignatureKey = (secretAccessKey, dateStamp, region, service) => {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, "aws4_request");
};

const formatAmzDate = (date = new Date()) => {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
};

const parseJsonArrayLike = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return String(value)
      .split(/\r?\n|,/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
};

const normalizeAssetUrl = (item) => {
  if (!item) return null;
  if (typeof item === "string") return item.trim() || null;
  if (typeof item.url === "string") return item.url.trim() || null;
  return null;
};

const MAX_DOWNLOAD_NAME = 150;
// The name the person will find in their folder. The type is always the one of the stored file. It goes in the address of the file,
// where accents and signs such as & lose the rest of the name.
const getDownloadName = (wanted, storedName) => {
  const extension = storedName.match(/\.[a-z0-9]{1,5}$/i)?.[0] || "";
  const clean = (typeof wanted === "string" ? wanted : "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, "y").replace(/[^\x20-\x7e]+|[\\/:*?"<>|#%+]+/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return storedName;
  const name = extension && clean.toLowerCase().endsWith(extension.toLowerCase()) ? clean.slice(0, -extension.length) : clean;
  return `${name.slice(0, MAX_DOWNLOAD_NAME).trim()}${extension}`;
};

const safeFileName = (fileName = "archivo") =>
  String(fileName || "archivo")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/^-+|-+$/g, "") || "archivo";

const getOrderIdFromPath = (path = "") => {
  const parts = String(path || "").split("/").filter(Boolean);
  return parts[0] === "orders" ? parts[1] : parts[0];
};

const isOrderScopedPath = ({ orderId, path }) => isCanonicalOrderAssetObjectKey({
  orderId,
  objectKey: path,
});

const inferCategory = ({ bucket, path, category }) => {
  if (category) return category;
  if (bucket === "payment-invoice") return "payment";
  if (bucket === "order-previews" || /\/preview\//i.test(path)) return "preview";
  if (/\/ref-images\//i.test(path)) return "reference";
  return "design";
};

const isCanonicalPaymentPath = ({ orderId, path, fileName }) => {
  const rawName = String(fileName || "");
  const safeName = safeFileName(rawName);
  const expectedPrefix = `orders/${orderId}/payment-`;
  const value = String(path || "");
  if (!value.startsWith(expectedPrefix) || value.includes("?") || value.includes("#") || value.includes("%")) return false;
  const suffix = value.slice(expectedPrefix.length);
  const separator = suffix.indexOf("-");
  return /^[0-9]+$/.test(suffix.slice(0, separator))
    && suffix.slice(separator + 1) === safeName
    && /^[a-z0-9._-]+$/.test(safeName);
};

export const getR2Config = (env = process.env) => {
  const accountId = getEnvValue(env, "R2_ACCOUNT_ID");
  const accessKeyId = getEnvValue(env, "R2_ACCESS_KEY_ID");
  const secretAccessKey = getEnvValue(env, "R2_SECRET_ACCESS_KEY");
  const bucket =
    getEnvValue(env, "R2_BUCKET") ||
    getEnvValue(env, "R2_BUCKET_PROD") ||
    getEnvValue(env, "R2_BUCKET_DEV");

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    return { configured: false };
  }

  return {
    configured: true,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    region: "auto",
    service: "s3",
  };
};

export const getOrderAssetUploadProvider = ({ bucket, sizeBytes, env = process.env }) => {
  const provider = String(getEnvValue(env, "STORAGE_PROVIDER") || "supabase").toLowerCase();
  if (provider === "supabase" || bucket !== "order-docs") {
    return { provider: "supabase", configured: true, reason: null };
  }
  const thresholdMb = Number(getEnvValue(env, "R2_UPLOAD_THRESHOLD_MB")) || DEFAULT_R2_THRESHOLD_MB;
  const requiresR2 = provider === "r2" || (provider === "hybrid" && Number(sizeBytes || 0) >= thresholdMb * MB);
  if (!requiresR2) return { provider: "supabase", configured: true, reason: null };
  if (!getR2Config(env).configured) {
    return { provider: null, configured: false, reason: "r2_required_but_unconfigured" };
  }
  return { provider: "r2", configured: true, reason: null };
};

export const shouldUseR2 = (options) => getOrderAssetUploadProvider(options).provider === "r2";

const r2ConfigurationError = () => jsonResponse(503, {
  code: "R2_UPLOAD_NOT_CONFIGURED",
  error: "R2 es necesario para este archivo, pero su configuración de almacenamiento no está completa. Contacta al administrador.",
});

const getStoragePathFromSupabaseUrl = ({ bucket, url }) => {
  if (!bucket || !url) return null;
  try {
    const parsed = new URL(url);
    const publicPrefix = `/storage/v1/object/public/${bucket}/`;
    const signedPrefix = `/storage/v1/object/sign/${bucket}/`;
    const objectPrefix = `/storage/v1/object/${bucket}/`;
    const matchedPrefix = [publicPrefix, signedPrefix, objectPrefix].find((prefix) =>
      parsed.pathname.includes(prefix)
    );
    if (!matchedPrefix) return null;
    const index = parsed.pathname.indexOf(matchedPrefix);
    return decodeURIComponent(parsed.pathname.slice(index + matchedPrefix.length));
  } catch {
    return null;
  }
};

export const isR2Url = (url = "") => String(url || "").startsWith(R2_SCHEME);
export const isSupabaseAssetRef = (value = "") => String(value || "").startsWith(SUPABASE_SCHEME);

const encodeAssetReferenceKey = (key = "") => String(key || "").split("/").map(encodeURIComponent).join("/");
const decodeAssetReferenceKey = (key = "") => {
  const segments = String(key || "").split("/");
  if (!segments.length || segments.some((segment) => !segment || segment === "." || segment === "..")) return null;
  try {
    return segments.map(decodeURIComponent).join("/");
  } catch {
    return null;
  }
};

export const buildSupabaseAssetRef = ({ bucket, key }) => `${SUPABASE_SCHEME}${bucket}/${encodeAssetReferenceKey(key)}`;

export const parseSupabaseAssetRef = (value = "") => {
  if (!isSupabaseAssetRef(value)) return null;
  const rest = String(value).slice(SUPABASE_SCHEME.length);
  const slashIndex = rest.indexOf("/");
  if (slashIndex <= 0) return null;
  const bucket = rest.slice(0, slashIndex);
  const key = decodeAssetReferenceKey(rest.slice(slashIndex + 1));
  if (!ORDER_ASSET_BUCKETS.has(bucket) || !key) return null;
  return { bucket, key };
};

export const parseR2Url = (url = "", { allowedBucket } = {}) => {
  if (!isR2Url(url)) return null;
  const rest = String(url).slice(R2_SCHEME.length);
  const slashIndex = rest.indexOf("/");
  if (slashIndex <= 0) return null;
  const bucket = rest.slice(0, slashIndex);
  const key = decodeAssetReferenceKey(rest.slice(slashIndex + 1));
  if (!key || (allowedBucket && bucket !== allowedBucket)) return null;
  return {
    bucket,
    key,
  };
};

export const buildR2Url = ({ bucket, key }) => `${R2_SCHEME}${bucket}/${encodeAssetReferenceKey(key)}`;

export const presignR2Url = ({
  method,
  key,
  bucket,
  expiresIn = DEFAULT_SIGNED_URL_TTL,
  downloadName = "archivo",
  contentType = "",
  inline = false,
  env = process.env,
}) => {
  const r2 = getR2Config(env);
  if (!r2.configured) {
    throw new Error("Cloudflare R2 no esta configurado en el servidor.");
  }

  const targetBucket = bucket || r2.bucket;
  const { amzDate, dateStamp } = formatAmzDate();
  const host = `${r2.accountId}.r2.cloudflarestorage.com`;
  const credentialScope = `${dateStamp}/${r2.region}/${r2.service}/aws4_request`;
  const credential = `${r2.accessKeyId}/${credentialScope}`;
  const canonicalUri = `/${normalizePath(targetBucket)}/${normalizePath(key)}`;
  const normalizedContentType = String(contentType || "").trim().toLowerCase();
  const inlinePreviewTypes = new Set([
    "application/pdf",
    "image/avif",
    "image/gif",
    "image/jpeg",
    "image/png",
    "image/webp",
  ]);
  const serveInline = inline === true && inlinePreviewTypes.has(normalizedContentType);
  // Only uploads send a Content-Type header. A browser GET does not, so signing it there makes R2 reject the link
  // with SignatureDoesNotMatch; downloads carry the type in response-content-type instead.
  const signedContentType = method.toUpperCase() === "GET" ? "" : normalizedContentType;
  const params = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD",
    "X-Amz-Credential": credential,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(Math.max(1, Math.min(Number(expiresIn) || DEFAULT_SIGNED_URL_TTL, 604800))),
    "X-Amz-SignedHeaders": signedContentType ? "content-type;host" : "host",
  };

  if (method.toUpperCase() === "GET") {
    params["response-content-disposition"] = serveInline
      ? "inline"
      : `attachment; filename="${safeFileName(downloadName)}"`;
    params["response-content-type"] = serveInline ? normalizedContentType : "application/octet-stream";
  }

  const canonicalQueryString = Object.entries(params)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([keyName, value]) => `${encodeRfc3986(keyName)}=${encodeRfc3986(value)}`)
    .join("&");

  const canonicalHeaders = [
    ...(signedContentType ? [`content-type:${signedContentType}`] : []),
    `host:${host}`,
    "",
  ].join("\n");

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    params["X-Amz-SignedHeaders"],
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = getSignatureKey(r2.secretAccessKey, dateStamp, r2.region, r2.service);
  const signature = hmac(signingKey, stringToSign, "hex");
  return `${r2.endpoint}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
};

const buildCanonicalQueryString = (params = {}) => Object.entries(params)
  .filter(([, value]) => value !== undefined && value !== null && value !== "")
  .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
  .map(([name, value]) => `${encodeRfc3986(name)}=${encodeRfc3986(value)}`)
  .join("&");

const decodeXmlValue = (value = "") => String(value)
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/&#([0-9]+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)))
  .replace(/&amp;/g, "&")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'");

const signedR2Fetch = async ({ method, key = "", bucket, query = {}, env = process.env }) => {
  const r2 = getR2Config(env);
  if (!r2.configured) {
    throw new Error("Cloudflare R2 no esta configurado en el servidor.");
  }

  const targetBucket = bucket || r2.bucket;
  const { amzDate, dateStamp } = formatAmzDate();
  const host = `${r2.accountId}.r2.cloudflarestorage.com`;
  const normalizedKey = normalizePath(key);
  const canonicalUri = normalizedKey
    ? `/${normalizePath(targetBucket)}/${normalizedKey}`
    : `/${normalizePath(targetBucket)}`;
  const canonicalQueryString = buildCanonicalQueryString(query);
  const payloadHash = sha256Hex("");
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalHeaders = [
    `host:${host}`,
    `x-amz-content-sha256:${payloadHash}`,
    `x-amz-date:${amzDate}`,
    "",
  ].join("\n");
  const credentialScope = `${dateStamp}/${r2.region}/${r2.service}/aws4_request`;
  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const signingKey = getSignatureKey(r2.secretAccessKey, dateStamp, r2.region, r2.service);
  const signature = hmac(signingKey, stringToSign, "hex");
  const authorization = [
    `AWS4-HMAC-SHA256 Credential=${r2.accessKeyId}/${credentialScope}`,
    `SignedHeaders=${signedHeaders}`,
    `Signature=${signature}`,
  ].join(", ");

  const response = await fetch(`${r2.endpoint}${canonicalUri}${canonicalQueryString ? `?${canonicalQueryString}` : ""}`, {
    method,
    headers: {
      Authorization: authorization,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    },
  });

  if (!response.ok && response.status !== 404) {
    const text = await response.text().catch(() => "");
    throw new Error(`R2 ${method} fallo (${response.status}): ${text || response.statusText}`);
  }

  return response;
};

const designerPreviewGeneration = new Map();

const isDesignerPreviewObjectStored = async ({ supabaseAdmin, provider, bucket, objectKey, env }) => {
  if (provider === "supabase") {
    const slashIndex = objectKey.lastIndexOf("/");
    const directory = objectKey.slice(0, slashIndex);
    const fileName = objectKey.slice(slashIndex + 1);
    const { data, error } = await supabaseAdmin.storage.from(bucket).list(directory, {
      limit: 10,
      search: fileName,
    });
    if (error) throw error;
    return (data || []).some((entry) => entry?.name === fileName);
  }

  if (provider === "r2") {
    const response = await signedR2Fetch({ method: "HEAD", bucket, key: objectKey, env });
    return response.status !== 404;
  }

  throw new Error("El proveedor del archivo no es válido.");
};

const getDesignerPreviewSourceUrl = async ({ supabaseAdmin, fileRecord, env }) => {
  if (fileRecord.provider === "supabase") {
    const { data, error } = await supabaseAdmin.storage
      .from(fileRecord.bucket)
      .createSignedUrl(fileRecord.object_key, DEFAULT_SIGNED_URL_TTL, { download: false });
    if (error || !data?.signedUrl) throw new Error("No se pudo preparar la lectura del archivo de origen.");
    return data.signedUrl;
  }

  if (fileRecord.provider === "r2") {
    return presignR2Url({
      method: "GET",
      bucket: fileRecord.bucket,
      key: fileRecord.object_key,
      expiresIn: DEFAULT_SIGNED_URL_TTL,
      env,
    });
  }

  throw new Error("El proveedor del archivo no es válido.");
};

const storeDesignerPreview = async ({ supabaseAdmin, fileRecord, objectKey, bytes, env, signal }) => {
  if (fileRecord.provider === "supabase") {
    const { error } = await supabaseAdmin.storage.from(fileRecord.bucket).upload(objectKey, bytes, {
      cacheControl: "31536000",
      contentType: "image/webp",
      upsert: true,
    });
    if (error) throw error;
    return;
  }

  if (fileRecord.provider === "r2") {
    const url = presignR2Url({
      method: "PUT",
      bucket: fileRecord.bucket,
      key: objectKey,
      expiresIn: DEFAULT_SIGNED_URL_TTL,
      contentType: "image/webp",
      env,
    });
    const response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "image/webp" },
      body: bytes,
      signal,
    });
    if (!response.ok) {
      const error = new Error("No se pudo guardar la variante de vista previa.");
      error.code = "PREVIEW_STORAGE_WRITE_FAILED";
      throw error;
    }
    return;
  }

  throw new Error("El proveedor del archivo no es válido.");
};

const ensureDesignerPreviewStored = async ({ supabaseAdmin, fileRecord, env = process.env }) => {
  if (!isDesignerPreviewableRaster(fileRecord)) {
    throw new Error("El formato no admite una vista previa rasterizada.");
  }

  const objectKey = getDesignerPreviewObjectPath({
    orderId: fileRecord.order_id,
    provider: fileRecord.provider,
    bucket: fileRecord.bucket,
    objectKey: fileRecord.object_key,
  });
  if (!objectKey) throw new Error("No se pudo determinar la ruta de la vista previa.");

  const workKey = `${fileRecord.provider}:${fileRecord.bucket}:${objectKey}`;
  if (designerPreviewGeneration.has(workKey)) return designerPreviewGeneration.get(workKey);

  const work = (async () => {
    if (await isDesignerPreviewObjectStored({
      supabaseAdmin,
      provider: fileRecord.provider,
      bucket: fileRecord.bucket,
      objectKey,
      env,
    })) {
      return { objectKey, reused: true };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 50_000);
    try {
      const sourceUrl = await getDesignerPreviewSourceUrl({ supabaseAdmin, fileRecord, env });
      const response = await fetch(sourceUrl, { signal: controller.signal });
      if (!response.ok) throw new Error("No se pudo leer el archivo de origen.");
      const bytes = await createDesignerPreviewBuffer(response, { signal: controller.signal });
      await storeDesignerPreview({ supabaseAdmin, fileRecord, objectKey, bytes, env, signal: controller.signal });
      return { objectKey, reused: false };
    } finally {
      clearTimeout(timeout);
    }
  })();

  designerPreviewGeneration.set(workKey, work);
  try {
    return await work;
  } finally {
    if (designerPreviewGeneration.get(workKey) === work) designerPreviewGeneration.delete(workKey);
  }
};

export const listR2OrderObjects = async ({
  bucket,
  prefix = "orders/",
  continuationToken = "",
  maxKeys = 250,
  env = process.env,
} = {}) => {
  const response = await signedR2Fetch({
    method: "GET",
    bucket,
    query: {
      "list-type": "2",
      "max-keys": String(Math.max(1, Math.min(Number(maxKeys) || 250, 1000))),
      prefix,
      "continuation-token": continuationToken,
    },
    env,
  });
  const xml = await response.text();
  const objects = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, contents]) => ({
    key: decodeXmlValue(contents.match(/<Key>([\s\S]*?)<\/Key>/)?.[1] || ""),
    lastModified: decodeXmlValue(contents.match(/<LastModified>([\s\S]*?)<\/LastModified>/)?.[1] || ""),
  })).filter((item) => item.key);
  const nextContinuationToken = decodeXmlValue(xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1] || "");

  return { objects, nextContinuationToken: nextContinuationToken || null };
};

const readProfile = (supabaseAdmin, userId) => supabaseAdmin
  .from("profiles")
  .select("id,name,email,role,employment_status,deleted_at")
  .eq("id", userId)
  .single();

export const createSupabaseAdminClient = (env = process.env) => {
  const envResult = getSupabaseAdminEnv(env);
  if (envResult.error) return { error: envResult.error };
  return {
    supabaseAdmin: createClient(envResult.supabaseUrl, envResult.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
};

const requireAuthenticated = async (authHeader = "", env = process.env, { supabaseAdmin: injectedClient } = {}) => {
  const envResult = getSupabaseAdminEnv(env);
  if (envResult.error) return { authorized: false, response: envResult.error };
  const { supabaseUrl, serviceRoleKey } = envResult;
  const accessToken = String(authHeader || "").replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) {
    return { authorized: false, response: jsonResponse(401, { error: "Token de autenticacion requerido." }) };
  }

  const supabaseAdmin = injectedClient || createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // F1-05: the profile read starts together with the token check instead of after it (one round trip less).
  const claimedUserId = readUnverifiedTokenSubject(accessToken);
  const earlyProfile = claimedUserId ? readProfile(supabaseAdmin, claimedUserId) : null;
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  const user = authData?.user;
  if (authError || !user?.id) {
    return { authorized: false, response: jsonResponse(401, { error: "Tu sesion expiro o no es valida." }) };
  }

  const { data: profile, error: profileError } = claimedUserId === user.id
    ? await earlyProfile
    : await readProfile(supabaseAdmin, user.id);

  if (profileError || !profile) {
    return { authorized: false, response: jsonResponse(403, { error: "No se encontro el perfil del usuario." }) };
  }
  if (profile.employment_status === false || profile.deleted_at) {
    return { authorized: false, response: jsonResponse(403, { error: "Tu perfil ya no tiene acceso al sistema." }) };
  }

  return { authorized: true, supabaseAdmin, user, profile };
};

// Orders with an invoice (ADR 0009). Without its tables, as before the migration, no order has one.
const hasInvoiceInCaja = async (supabaseAdmin, orderId) => {
  const { data, error } = await supabaseAdmin
    .from("order_invoices")
    .select("id")
    .eq("order_id", orderId)
    .in("status", ["sent", "partial", "paid", "credit"])
    .limit(1);
  return !error && Array.isArray(data) && data.length > 0;
};

const isInvoiceFlowOn = async (supabaseAdmin) => {
  const { data, error } = await supabaseAdmin.rpc("invoice_flow_enabled");
  return !error && data === true;
};

const userCanAccessOrder = async ({ supabaseAdmin, order, userId, role }) => {
  if (!order?.id || !userId) return false;
  if (role === "admin") return true;
  if (role === "semi_admin") return true;
  if (ORDER_ASSIGNMENT_FIELDS.some((field) => order[field] === userId)) return true;
  if (role === "delivery" && ["in_Completed", "in_Delivered"].includes(order.status)) return true;
  // An invoice waits for the whole Caja, not for one cashier.
  if (role === "quote") return hasInvoiceInCaja(supabaseAdmin, order.id);

  const areaCode = PRODUCER_AREA_BY_ROLE[role];
  if (!areaCode) return false;

  const { data, error } = await supabaseAdmin
    .from("order_production_files")
    .select("id")
    .eq("order_id", order.id)
    .eq("production_area_code", areaCode)
    .limit(1);

  return !error && Array.isArray(data) && data.length > 0;
};

const readOrderRow = (supabaseAdmin, orderId) => supabaseAdmin
  .from("orders")
  .select("*")
  .eq("id", orderId)
  .single();

const loadOrderForAccess = async ({ supabaseAdmin, orderId, userId, role, preloadedOrder }) => {
  const { data: order, error } = preloadedOrder || await readOrderRow(supabaseAdmin, orderId);

  if (error || !order) {
    return { error: jsonResponse(404, { error: "No se encontro la orden." }) };
  }

  const allowed = await userCanAccessOrder({ supabaseAdmin, order, userId, role });
  if (!allowed) {
    return { error: jsonResponse(403, { error: "No tienes acceso a esta orden." }) };
  }

  return { order };
};

export const validateOrderAssetAction = ({ order, role, userId, category, action }) => {
  if (!order || !role) return jsonResponse(403, { error: "No se pudo validar el acceso al archivo." });
  if (action === "read") return null;
  if (category === "payment") {
    return role === "quote" && order.status === "in_Quote" && order.quote_id === userId
      && !order.is_archived && !order.is_archived_admin && order.operational_status !== "blocked"
      ? null
      : jsonResponse(403, { error: "Solo el responsable asignado de Caja puede cargar o reemplazar comprobantes." });
  }
  const isSemiAdminAssetParticipant = role === "semi_admin"
    && category !== "payment"
    && SEMI_ADMIN_ASSET_MANAGE_STATUSES.has(order.status)
    && (order.created_by === userId
      || order.seller_id === userId
      || order.designer_id === userId
      || order.quote_id === userId
      || order.delivery_id === userId);
  const canManageSemiAdminAssets = isSemiAdminAssetParticipant
    && !order.is_archived
    && !order.is_archived_admin
    && order.operational_status !== "blocked";
  const assignedDesignerCanManageDesignFile = role === "designer"
    && category === "design"
    && order.designer_id === userId
    && !order.is_archived
    && !order.is_archived_admin
    && !order.is_archived_designer
    && order.operational_status !== "blocked";
  if ((TERMINAL_ORDER_STATUSES.has(order.status)
      && !canManageSemiAdminAssets && !assignedDesignerCanManageDesignFile)
      || order.is_archived_admin
      || order.is_archived) {
    return jsonResponse(409, { error: "No se pueden modificar archivos de una orden cerrada o archivada." });
  }
  if (role === "seller" && SELLER_FILE_WRITE_BLOCKED_STATUSES.has(order?.status)) {
    return jsonResponse(409, { error: "No se pueden modificar archivos de una orden en cotizacion." });
  }
  if (order.operational_status === "blocked") {
    return jsonResponse(409, { error: "La orden esta bloqueada. Resuelve el bloqueo antes de modificar archivos." });
  }
  if (role === "admin") return null;
  if (role === "quote") {
    return category === "payment" && order.status === "in_Quote"
      ? null
      : jsonResponse(403, { error: "Caja solo puede administrar comprobantes durante la cotizacion." });
  }
  if (role === "designer") {
    if (assignedDesignerCanManageDesignFile) return null;

    return category !== "payment" && order.status === "in_Design" && order.order_design_type === "INTERNAL_DESING"
      ? null
      : jsonResponse(403, { error: "Diseño solo puede modificar archivos de diseño interno en su etapa." });
  }
  if (role === "seller") {
    const sellerStage = order.status === "Pending" && order.order_design_type === "EXTERNAL_DESING";
    return category !== "payment" && sellerStage
      ? null
      : jsonResponse(403, { error: "Ventas solo puede modificar archivos de diseño externo mientras la orden esta en Ventas." });
  }
  if (role === "semi_admin") {
    if (canManageSemiAdminAssets) return null;
    return jsonResponse(403, { error: "Debes ser participante de una etapa permitida para gestionar archivos de esta orden." });
  }
  return jsonResponse(403, { error: "Tu rol solo tiene acceso de lectura a los archivos de esta orden." });
};

// The photos of what the client sent, which can be a receipt: whoever attends the client brings them until the order is delivered
// (ADR 0018). And what an order with an invoice adds: its designer brings the photo of the payment, Caja the one of the next
// payments, and its designer the voucher while Caja collects. Never replaces validateOrderAssetAction: it is asked only after that
// one said no.
const canWriteInvoicedOrderAsset = async ({ supabaseAdmin, order, role, userId, category }) => {
  if (order.operational_status === "blocked") return false;
  // A credit can be paid long after its order was closed and archived.
  if (role === "quote") return category === "payment" && order.status !== "cancelled" && hasInvoiceInCaja(supabaseAdmin, order.id);
  if (role === "admin") return category === "payment" && order.status !== "cancelled";
  if (order.is_archived || order.is_archived_admin) return false;
  const isItsDesigner = ["designer", "semi_admin"].includes(role) && order.designer_id === userId && !order.is_archived_designer;
  if (category === "payment") {
    const isAttended = role === "semi_admin" || (role === "seller" && [order.seller_id, order.created_by].includes(userId));
    if (isAttended && !["in_Delivered", "cancelled"].includes(order.status)) return true;
    const carries = isItsDesigner && order.status === "in_Design";
    return carries && order.payment_status === "Pending_Payment" && isInvoiceFlowOn(supabaseAdmin);
  }
  return category === "preview" && isItsDesigner && order.status === "in_Quote" && hasInvoiceInCaja(supabaseAdmin, order.id);
};

export const authorizeOrderAssetWrite = async ({ supabaseAdmin, order, role, userId, category, action }) => {
  const refusal = validateOrderAssetAction({ order, role, userId, category, action });
  return refusal && await canWriteInvoicedOrderAsset({ supabaseAdmin, order, role, userId, category }) ? null : refusal;
};

const buildAssetReference = ({ provider, bucket, objectKey }) => (
  provider === "r2" ? buildR2Url({ bucket, key: objectKey }) : buildSupabaseAssetRef({ bucket, key: objectKey })
);

const reserveOrderAsset = async ({ supabaseAdmin, orderId, provider, bucket, objectKey, fileName, contentType, sizeBytes, category, userId }) => {
  const record = {
    order_id: orderId,
    provider,
    bucket,
    object_key: objectKey,
    original_filename: fileName,
    content_type: contentType,
    size_bytes: Number.isFinite(sizeBytes) ? sizeBytes : null,
    category,
    status: "uploading",
    uploaded_by: userId,
  };
  const { data: existing, error: existingError } = await supabaseAdmin
    .from("order_files")
    .select("*")
    .eq("provider", provider)
    .eq("bucket", bucket)
    .eq("object_key", objectKey)
    .maybeSingle();
  if (existingError) return { error: existingError };
  if (existing) {
    if (existing.order_id !== orderId || existing.uploaded_by !== userId || existing.status === "uploaded") {
      return { conflict: true };
    }
    return { fileRecord: existing };
  }
  const { data: fileRecord, error } = await supabaseAdmin.from("order_files").insert(record).select("*").single();
  if (error?.code === "23505") {
    // A concurrent identical request reserved this path first: treat it as the
    // same reservation when it belongs to the same order and actor.
    const { data: winner } = await supabaseAdmin
      .from("order_files").select("*")
      .eq("provider", provider).eq("bucket", bucket).eq("object_key", objectKey)
      .maybeSingle();
    if (winner && winner.order_id === orderId && winner.uploaded_by === userId && winner.status !== "uploaded") {
      return { fileRecord: winner };
    }
    return { conflict: true };
  }
  return { fileRecord, error };
};

// A pre-order object has no order_files row yet.  Reserve it in its own
// server-only table before issuing a signed URL so it remains bound to both
// the authenticated actor and the creation idempotency key.
// Only the database dates it and says when it expired: the clock of this machine can be wrong.
const reservePreorderAsset = async ({ supabaseAdmin, orderId, idempotencyKey, provider, bucket, objectKey, fileName, contentType, sizeBytes, category, userId }) => {
  const { data: existing, error: existingError } = await supabaseAdmin
    .from("order_asset_preupload_reservations")
    .select("*")
    .eq("provider", provider)
    .eq("bucket", bucket)
    .eq("object_key", objectKey)
    .maybeSingle();
  if (existingError) return { error: existingError };
  if (existing) {
    if (existing.status !== "reserved" || existing.actor_id !== userId || existing.order_id !== orderId || existing.idempotency_key !== idempotencyKey) {
      return { conflict: true };
    }
    return { reservation: existing };
  }
  const { data: reservation, error } = await supabaseAdmin
    .from("order_asset_preupload_reservations")
    .insert({
      order_id: orderId,
      actor_id: userId,
      idempotency_key: idempotencyKey,
      provider,
      bucket,
      object_key: objectKey,
      original_filename: fileName,
      content_type: contentType,
      size_bytes: Number.isFinite(sizeBytes) ? sizeBytes : null,
      category,
      status: "reserved",
    })
    .select("*")
    .single();
  if (error?.code === "23505") {
    // A concurrent identical request (e.g. a client retry while the first call is
    // still running) reserved this path first: reuse it if it matches.
    const { data: winner } = await supabaseAdmin
      .from("order_asset_preupload_reservations").select("*")
      .eq("provider", provider).eq("bucket", bucket).eq("object_key", objectKey)
      .maybeSingle();
    if (winner && winner.status === "reserved" && winner.actor_id === userId
      && winner.order_id === orderId && winner.idempotency_key === idempotencyKey) {
      return { reservation: winner };
    }
    return { conflict: true };
  }
  return { reservation, error };
};

const collectLegacySupabaseTargets = (order) => {
  const targets = [];
  const addUrl = (bucket, url) => {
    const cleanUrl = normalizeAssetUrl(url);
    if (!cleanUrl || isR2Url(cleanUrl)) return;
    const path = getStoragePathFromSupabaseUrl({ bucket, url: cleanUrl });
    if (path) targets.push({ bucket, path });
  };

  parseJsonArrayLike(order?.order_file_url).forEach((url) => addUrl("order-docs", url));
  parseJsonArrayLike(order?.reference_images).forEach((url) => addUrl("order-docs", url));
  addUrl("order-previews", order?.preview_image);
  addUrl("payment-invoice", order?.invoice_payment);
  return targets;
};

const collectLegacyR2Targets = (order) => {
  const urls = [
    ...parseJsonArrayLike(order?.order_file_url),
    ...parseJsonArrayLike(order?.reference_images),
    order?.preview_image,
    order?.invoice_payment,
  ].map(normalizeAssetUrl).filter(Boolean);

  return urls.map(parseR2Url).filter(Boolean);
};

const getPreviewCleanupPath = ({ provider, bucket, objectKey }) => {
  const orderId = getOrderIdFromPath(objectKey);
  if (
    (provider === "supabase" && !["order-docs", "order-previews"].includes(bucket))
    || !orderId
    || !String(objectKey || "").startsWith(`orders/${orderId}/`)
    || isDesignerPreviewObjectPath({ orderId, objectKey })
  ) {
    return null;
  }

  return getDesignerPreviewObjectPath({ orderId, provider, bucket, objectKey });
};

export const removeSupabaseTargets = async ({ supabaseAdmin, targets }) => {
  let removed = 0;
  const errors = [];
  const grouped = new Map();

  targets.forEach((target) => {
    if (!target?.bucket || !target?.path) return;
    if (!grouped.has(target.bucket)) grouped.set(target.bucket, new Set());
    grouped.get(target.bucket).add(target.path);
    const previewPath = getPreviewCleanupPath({
      provider: "supabase",
      bucket: target.bucket,
      objectKey: target.path,
    });
    if (previewPath) grouped.get(target.bucket).add(previewPath);
  });

  for (const [bucket, pathSet] of grouped) {
    const paths = [...pathSet];
    if (!paths.length) continue;
    const { error } = await supabaseAdmin.storage.from(bucket).remove(paths);
    if (error) {
      errors.push({ provider: "supabase", bucket, paths, message: error.message });
    } else {
      removed += paths.length;
    }
  }

  return { removed, errors };
};

const storagePrefixesForOrder = (orderId) => [
  { bucket: "order-docs", prefix: `orders/${orderId}/files` },
  { bucket: "order-docs", prefix: `orders/${orderId}/ref-images` },
  { bucket: "order-previews", prefix: `orders/${orderId}/preview` },
  { bucket: "payment-invoice", prefix: orderId },
];

export const removeSupabasePrefix = async ({ supabaseAdmin, bucket, prefix }) => {
  const limit = 1000;
  let removed = 0;
  const errors = [];

  while (true) {
    const { data, error } = await supabaseAdmin.storage
      .from(bucket)
      .list(prefix, {
        limit,
        offset: 0,
        sortBy: { column: "name", order: "asc" },
      });

    if (error) {
      errors.push({ provider: "supabase", bucket, prefix, message: error.message });
      break;
    }

    const items = data || [];
    const paths = items
      .filter((item) => item?.name && item.name !== ".emptyFolderPlaceholder")
      .map((item) => `${prefix}/${item.name}`);

    if (paths.length > 0) {
      const { error: removeError } = await supabaseAdmin.storage.from(bucket).remove(paths);
      if (removeError) {
        errors.push({ provider: "supabase", bucket, prefix, message: removeError.message });
        break;
      }
      removed += paths.length;
    }

    if (items.length < limit) break;
  }

  return { removed, errors };
};

const removeSupabasePrefixesForOrder = async ({ supabaseAdmin, orderId }) => {
  let removed = 0;
  const errors = [];

  for (const target of storagePrefixesForOrder(orderId)) {
    const result = await removeSupabasePrefix({ supabaseAdmin, ...target });
    removed += result.removed;
    errors.push(...result.errors);
  }

  return { removed, errors };
};

export const removeR2Targets = async ({ targets, env = process.env }) => {
  let removed = 0;
  const errors = [];
  const r2 = getR2Config(env);
  const deduped = new Map();

  targets.forEach((target) => {
    const key = target?.object_key || target?.key;
    if (!key) return;
    const bucket = target?.bucket || r2.bucket;
    deduped.set(`${bucket}:${key}`, { bucket, key });
    const previewPath = getPreviewCleanupPath({ provider: "r2", bucket, objectKey: key });
    if (previewPath) deduped.set(`${bucket}:${previewPath}`, { bucket, key: previewPath });
  });

  if (!deduped.size) return { removed, errors };
  if (!r2.configured) {
    return {
      removed,
      errors: [...deduped.values()].map(({ bucket, key }) => ({
        provider: "r2",
        bucket,
        key,
        message: "R2 no esta configurado.",
      })),
    };
  }

  for (const { bucket, key } of deduped.values()) {
    try {
      await signedR2Fetch({ method: "DELETE", bucket, key, env });
      removed += 1;
    } catch (error) {
      errors.push({ provider: "r2", bucket, key, message: error?.message || "No se pudo borrar en R2." });
    }
  }

  return { removed, errors };
};

const buildR2UploadResponse = ({ bucket, key, contentType, fileRecord = null, shouldRegister = true, preorder = null, env = process.env }) => ({
  provider: "r2",
  shouldRegister,
  upload: {
    method: "PUT",
    url: presignR2Url({
      method: "PUT",
      bucket,
      key,
      contentType,
      expiresIn: DEFAULT_SIGNED_URL_TTL,
      env,
    }),
    headers: contentType ? { "Content-Type": String(contentType).trim().toLowerCase() } : {},
  },
  storedUrl: buildR2Url({ bucket, key }),
  file: fileRecord,
  ...(preorder ? { preorder } : {}),
});

const isPrivateAddress = (address = "") => {
  const ipVersion = isIP(address);
  if (!ipVersion) return false;

  if (ipVersion === 4) {
    const parts = address.split(".").map(Number);
    return (
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      parts[0] === 0
    );
  }

  const normalized = address.toLowerCase();
  return normalized === "::1" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:");
};

const assertSafeRemoteUrl = async (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ""));
  } catch {
    throw new Error("URL de imagen invalida.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Solo se permiten imagenes remotas http/https.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new Error("No se permiten URLs locales.");
  }

  if (isPrivateAddress(hostname)) {
    throw new Error("No se permiten URLs privadas o locales.");
  }

  const addresses = await lookup(hostname, { all: true }).catch(() => []);
  if (addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new Error("No se permiten URLs privadas o locales.");
  }

  return parsed;
};

const fetchRemoteImage = async (url, redirectCount = 0) => {
  if (redirectCount > 3) throw new Error("La URL remota redirige demasiadas veces.");
  const parsed = await assertSafeRemoteUrl(url);

  const response = await fetch(parsed.toString(), {
    redirect: "manual",
    headers: {
      Accept: "image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,*/*;q=0.8",
      "User-Agent": "NeonPrint-FileImporter/1.0",
    },
  });

  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");
    if (!location) throw new Error("La imagen remota redirige sin destino valido.");
    return fetchRemoteImage(new URL(location, parsed).toString(), redirectCount + 1);
  }

  if (!response.ok) {
    throw new Error("No se pudo descargar la imagen remota.");
  }

  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > MAX_IMPORTED_URL_BYTES) {
    throw new Error(`La imagen remota supera el limite de ${Math.round(MAX_IMPORTED_URL_BYTES / MB)} MB.`);
  }

  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_IMPORTED_URL_BYTES) {
    throw new Error(`La imagen remota supera el limite de ${Math.round(MAX_IMPORTED_URL_BYTES / MB)} MB.`);
  }

  const contentType = (response.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase();
  const rawName = safeFileName(parsed.pathname.split("/").filter(Boolean).pop() || "imagen-arrastrada");
  const extension = IMAGE_EXTENSION_BY_TYPE[contentType];
  const fileName = extension && !/\.[a-z0-9]{2,5}$/i.test(rawName) ? `${rawName}.${extension}` : rawName;
  const fileLike = { name: fileName, type: contentType };
  if (!isAllowedImageFile(fileLike)) {
    throw new Error("La URL arrastrada no corresponde a una imagen permitida.");
  }

  return {
    fileName,
    contentType,
    base64: Buffer.from(arrayBuffer).toString("base64"),
  };
};

const validateUploadRequestPolicy = ({ bucket, category, fileName, contentType }) => {
  const validation = validateUploadPolicy({ bucket, category, fileName, contentType });
  if (validation.valid) return null;
  return jsonResponse(415, { error: validation.error || "Tipo de archivo no permitido para este destino." });
};

export async function handleInitiateFileUpload(payload = {}, env = process.env) {
  const auth = await requireAuthenticated(env.authHeader, env);
  if (!auth.authorized) return auth.response;
  const { supabaseAdmin, user, profile } = auth;

  const orderId = String(payload?.orderId || getOrderIdFromPath(payload?.path) || "").trim();
  const bucket = String(payload?.bucket || "order-docs").trim();
  const path = String(payload?.path || "").trim();
  const rawFileName = String(payload?.fileName || path.split("/").pop() || "");
  const fileName = safeFileName(rawFileName);
  const sizeBytes = Number(payload?.sizeBytes || payload?.size || 0);
  const contentType = String(payload?.contentType || "application/octet-stream").trim();
  const category = inferCategory({ bucket, path, category: payload?.category });
  const idempotencyKey = String(payload?.idempotencyKey || "").trim();

  if (!orderId || !ORDER_ASSET_BUCKETS.has(bucket) || !path || !fileName || !isOrderScopedPath({ orderId, path })) {
    return jsonResponse(400, { error: "Faltan datos requeridos para iniciar la subida." });
  }

  const policyError = validateUploadRequestPolicy({ bucket, category, fileName, contentType });
  if (policyError) return policyError;
  if (category === "payment" && !isCanonicalPaymentPath({ orderId, path, fileName: rawFileName })) {
    return jsonResponse(400, { error: "La ruta del comprobante de pago no es canónica." });
  }

  const uploadSelection = getOrderAssetUploadProvider({ bucket, sizeBytes, env });

  const limit = ORDER_FILE_BUCKET_LIMITS[bucket];
  if (limit && sizeBytes > limit && uploadSelection.provider !== "r2") {
    return jsonResponse(413, { error: `El archivo supera el limite permitido de ${Math.round(limit / MB)} MB.` });
  }

  const access = await loadOrderForAccess({ supabaseAdmin, orderId, userId: user.id, role: profile.role });
  if (access.error) {
    if (access.error.status === 404) {
      // Payment evidence belongs to a persisted order with an assigned Caja
      // owner; unlike design assets, it must never use the pre-order upload
      // reservation flow.
      if (category === "payment") {
        return jsonResponse(403, { error: "Los comprobantes de pago requieren una orden existente y un responsable de Caja asignado." });
      }
      if (
        PREORDER_R2_ROLES.has(profile.role) &&
        UUID_PATTERN.test(orderId) &&
        UUID_PATTERN.test(idempotencyKey) &&
        idempotencyKey === orderId &&
        isOrderScopedPath({ orderId, path })
      ) {
        if (uploadSelection.reason === "r2_required_but_unconfigured") return r2ConfigurationError();
        const provider = getOrderAssetUploadProvider({ bucket, sizeBytes, env }).provider;
        if (!provider) return r2ConfigurationError();
        const r2 = getR2Config(env);
        const targetBucket = provider === "r2" ? r2.bucket : bucket;
        const reservation = await reservePreorderAsset({
          supabaseAdmin,
          orderId,
          idempotencyKey,
          provider,
          bucket: targetBucket,
          objectKey: path,
          fileName: payload?.fileName || fileName,
          contentType,
          sizeBytes,
          category,
          userId: user.id,
        });
        if (reservation.conflict) return jsonResponse(409, { error: "La ruta de este archivo previo ya está reservada." });
        if (reservation.error || !reservation.reservation) return internalError("No se pudo reservar el archivo previo.", "PREORDER_RESERVATION_FAILED");
        if (provider === "r2") {
          return jsonResponse(200, buildR2UploadResponse({
            bucket: r2.bucket,
            key: path,
            contentType,
            shouldRegister: false,
            preorder: {
              provider: "r2",
              bucket: r2.bucket,
              objectKey: path,
              category,
              originalFilename: payload?.fileName || fileName,
              contentType,
              sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : null,
              reservationId: reservation.reservation.id,
            },
            env,
          }));
        }

        const { data: signedUpload, error: signedUploadError } = await supabaseAdmin.storage
          .from(bucket)
          .createSignedUploadUrl(path);
        if (signedUploadError || !signedUpload?.token) {
          return internalError("No se pudo autorizar la subida segura.", "SIGNED_UPLOAD_CREATE_FAILED");
        }
        return jsonResponse(200, {
          provider: "supabase",
          bucket,
          objectKey: path,
          assetRef: buildSupabaseAssetRef({ bucket, key: path }),
          shouldRegister: false,
          upload: { path, token: signedUpload.token },
          preorder: {
            provider: "supabase",
            bucket,
            objectKey: path,
            category,
            originalFilename: payload?.fileName || fileName,
            contentType,
            sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : null,
            reservationId: reservation.reservation.id,
          },
        });
      }
      return jsonResponse(404, { error: "La orden aun no existe o no admite archivos previos." });
    }
    return access.error;
  }

  const writeAccessError = await authorizeOrderAssetWrite({ supabaseAdmin, order: access.order, role: profile.role, userId: user.id, category, action: "initiate" });
  if (writeAccessError) return writeAccessError;
  if (uploadSelection.reason === "r2_required_but_unconfigured") return r2ConfigurationError();

  if (uploadSelection.provider !== "r2") {
    const reservation = await reserveOrderAsset({
      supabaseAdmin,
      orderId,
      provider: "supabase",
      bucket,
      objectKey: path,
      fileName: payload?.fileName || fileName,
      contentType,
      sizeBytes,
      category,
      userId: user.id,
    });
    if (reservation.conflict) return jsonResponse(409, { error: "Ya existe un archivo con esta ruta. Selecciona nuevamente el archivo." });
    if (reservation.error || !reservation.fileRecord) return internalError("No se pudo reservar el archivo.", "FILE_RESERVATION_FAILED");
    const { data: signedUpload, error: signedUploadError } = await supabaseAdmin.storage
      .from(bucket)
      .createSignedUploadUrl(path);
    if (signedUploadError || !signedUpload?.token) {
      return internalError("No se pudo autorizar la subida segura.", "SIGNED_UPLOAD_CREATE_FAILED");
    }
    return jsonResponse(200, {
      provider: "supabase",
      bucket,
      objectKey: path,
      assetRef: buildSupabaseAssetRef({ bucket, key: path }),
      shouldRegister: true,
      file: reservation.fileRecord,
      upload: { path, token: signedUpload.token },
    });
  }

  const r2 = getR2Config(env);
  const objectKey = category === "payment" ? path : `orders/${orderId}/${category}/${Date.now()}-${fileName}`;

  const reservation = await reserveOrderAsset({
    supabaseAdmin, orderId, provider: "r2", bucket: r2.bucket, objectKey,
    fileName: payload?.fileName || fileName, contentType, sizeBytes, category, userId: user.id,
  });
  if (reservation.conflict) return jsonResponse(409, { error: "Ya existe un archivo con esta ruta. Intenta nuevamente." });
  if (reservation.error || !reservation.fileRecord) {
    return internalError("No se pudo registrar el archivo.", "FILE_RECORD_CREATE_FAILED");
  }

  return jsonResponse(200, buildR2UploadResponse({
    bucket: r2.bucket,
    key: objectKey,
    contentType,
    fileRecord: reservation.fileRecord,
    env,
  }));
}

const updateCompletedOrderFile = async ({ supabaseAdmin, fileRecord, fields }) => {
  const { data, error } = await supabaseAdmin
    .from("order_files")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", fileRecord.id)
    .eq("order_id", fileRecord.order_id)
    .eq("provider", fileRecord.provider)
    .eq("bucket", fileRecord.bucket)
    .eq("object_key", fileRecord.object_key)
    .eq("uploaded_by", fileRecord.uploaded_by)
    .select("*")
    .single();
  return { data, error };
};

const readPaymentReceiptBytes = async ({ supabaseAdmin, fileRecord, env }) => {
  let signedUrl;
  if (fileRecord.provider === "supabase") {
    const { data, error } = await supabaseAdmin.storage.from(fileRecord.bucket)
      .createSignedUrl(fileRecord.object_key, DEFAULT_SIGNED_URL_TTL);
    if (error || !data?.signedUrl) throw new Error(PAYMENT_IMAGE_ERROR);
    signedUrl = data.signedUrl;
  } else if (fileRecord.provider === "r2") {
    signedUrl = presignR2Url({
      method: "GET", bucket: fileRecord.bucket, key: fileRecord.object_key,
      expiresIn: DEFAULT_SIGNED_URL_TTL, env,
    });
  } else {
    throw new Error(PAYMENT_IMAGE_ERROR);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let reader;
  try {
    const response = await fetch(signedUrl, { signal: controller.signal });
    if (!response.ok || Number(response.headers.get("content-length") || 0) > PAYMENT_IMAGE_MAX_BYTES) {
      throw new Error(PAYMENT_IMAGE_ERROR);
    }
    reader = response.body?.getReader();
    if (!reader) throw new Error(PAYMENT_IMAGE_ERROR);
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > PAYMENT_IMAGE_MAX_BYTES) throw new Error(PAYMENT_IMAGE_ERROR);
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  } finally {
    controller.abort();
    await reader?.cancel().catch(() => {});
    clearTimeout(timeout);
  }
};

export const finalizeOrderFileCompletion = async ({ supabaseAdmin, fileRecord, failed, env }) => {
  if (fileRecord.category !== "payment") {
    return updateCompletedOrderFile({
      supabaseAdmin,
      fileRecord,
      fields: { status: failed ? "failed" : "uploaded" },
    });
  }

  if (failed) {
    return updateCompletedOrderFile({
      supabaseAdmin,
      fileRecord,
      fields: { status: "failed", payment_image_verified_at: null },
    });
  }

  try {
    const bytes = await readPaymentReceiptBytes({ supabaseAdmin, fileRecord, env });
    const verification = await verifyPaymentReceiptBytes({ bytes, declaredContentType: fileRecord.content_type });
    if (!verification.valid) throw new Error(verification.error);
    return updateCompletedOrderFile({
      supabaseAdmin,
      fileRecord,
      fields: {
        status: "uploaded",
        content_type: verification.contentType,
        payment_image_verified_at: new Date().toISOString(),
      },
    });
  } catch {
    const failedResult = await updateCompletedOrderFile({
      supabaseAdmin,
      fileRecord,
      fields: { status: "failed", payment_image_verified_at: null },
    });
    return { ...failedResult, validationError: PAYMENT_IMAGE_ERROR };
  }
};

const createPreviewAfterUpload = async ({ supabaseAdmin, fileRecord, env }) => {
  if (!isDesignerPreviewableRaster(fileRecord)) return "not_applicable";
  try {
    await ensureDesignerPreviewStored({ supabaseAdmin, fileRecord, env });
    return "ready";
  } catch (error) {
    console.error("[designer-preview] No se pudo generar la variante", {
      fileId: fileRecord.id,
      provider: fileRecord.provider,
      code: error?.code || "PREVIEW_GENERATION_FAILED",
    });
    return "deferred";
  }
};

export async function handleBindPreorderFileUpload(payload = {}, env = process.env) {
  const auth = await requireAuthenticated(env.authHeader, env);
  if (!auth.authorized) return auth.response;
  const { supabaseAdmin, user, profile } = auth;

  const orderId = String(payload?.orderId || "").trim();
  const provider = String(payload?.provider || "").trim();
  const bucket = String(payload?.bucket || "").trim();
  const objectKey = String(payload?.objectKey || "").trim();
  const rawFileName = String(payload?.fileName || objectKey.split("/").pop() || "");
  const fileName = safeFileName(rawFileName);
  const contentType = String(payload?.contentType || "application/octet-stream").trim();
  const sizeBytes = Number(payload?.sizeBytes || 0);
  const category = inferCategory({ bucket, path: objectKey, category: payload?.category });

  if (!orderId || !["r2", "supabase"].includes(provider) || !ORDER_ASSET_BUCKETS.has(bucket) || !objectKey || !fileName) {
    return jsonResponse(400, { error: "Los datos del archivo previo no son validos." });
  }
  if (!isOrderScopedPath({ orderId, path: objectKey })) {
    return jsonResponse(400, { error: "El archivo no pertenece a la orden indicada." });
  }

  const policyError = validateUploadRequestPolicy({ bucket, category, fileName, contentType });
  if (policyError) return policyError;
  if (category === "payment" && !isCanonicalPaymentPath({ orderId, path: objectKey, fileName: rawFileName })) {
    return jsonResponse(400, { error: "La ruta del comprobante de pago no es canónica." });
  }
  const r2 = getR2Config(env);
  if (provider === "r2" && (!r2.configured || bucket !== r2.bucket)) {
    return jsonResponse(400, { error: "El bucket R2 indicado no es valido." });
  }

  const access = await loadOrderForAccess({ supabaseAdmin, orderId, userId: user.id, role: profile.role });
  if (access.error) return access.error;
  const writeAccessError = await authorizeOrderAssetWrite({ supabaseAdmin, order: access.order, role: profile.role, userId: user.id, category, action: "complete" });
  if (writeAccessError) return writeAccessError;

  const reservation = await reserveOrderAsset({
    supabaseAdmin, orderId, provider, bucket, objectKey,
    fileName: payload?.fileName || fileName, contentType, sizeBytes, category, userId: user.id,
  });
  if (reservation.conflict || reservation.error || !reservation.fileRecord) {
    return reservation.conflict
      ? jsonResponse(409, { error: "Este archivo ya fue asociado a una orden." })
      : internalError("No se pudo asociar el archivo previo a la orden.", "PREORDER_FILE_BIND_FAILED");
  }
  const completed = await finalizeOrderFileCompletion({
    supabaseAdmin,
    fileRecord: reservation.fileRecord,
    failed: false,
    env,
  });
  if (completed.error || !completed.data) return internalError("No se pudo completar el archivo previo.", "PREORDER_FILE_BIND_FAILED");
  if (completed.validationError) return jsonResponse(422, { error: "El comprobante no contiene una imagen compatible verificada." });
  const fileRecord = completed.data;
  const previewStatus = await createPreviewAfterUpload({ supabaseAdmin, fileRecord, env });

  return jsonResponse(200, {
    file: fileRecord,
    storedUrl: buildAssetReference({ provider: fileRecord.provider, bucket: fileRecord.bucket, objectKey: fileRecord.object_key }),
    previewStatus,
  });
}

export async function handleCompleteFileUpload(payload = {}, env = process.env) {
  const auth = await requireAuthenticated(env.authHeader, env);
  if (!auth.authorized) return auth.response;
  const { supabaseAdmin, user, profile } = auth;

  const provider = String(payload?.provider || "supabase").trim();
  const orderId = String(payload?.orderId || getOrderIdFromPath(payload?.path || payload?.objectKey) || "").trim();
  if (!orderId) return jsonResponse(400, { error: "Falta orderId." });

  const fileId = String(payload?.fileId || payload?.file?.id || "").trim();
  if (!fileId || !["supabase", "r2"].includes(provider)) return jsonResponse(400, { error: "Faltan datos de la reserva del archivo." });

  let recordQuery = supabaseAdmin
    .from("order_files")
    .select("*")
    .eq("id", fileId)
    .eq("order_id", orderId)
    .eq("provider", provider)
    .eq("uploaded_by", user.id);
  if (provider === "supabase") {
    const bucket = String(payload?.bucket || "").trim();
    const path = String(payload?.path || "").trim();
    if (!ORDER_ASSET_BUCKETS.has(bucket) || !path) return jsonResponse(400, { error: "Faltan datos de la reserva del archivo." });
    recordQuery = recordQuery.eq("bucket", bucket).eq("object_key", path);
  }
  const { data: fileRecord, error: recordError } = await recordQuery.maybeSingle();
  if (recordError || !fileRecord) return jsonResponse(404, { error: "No se encontró la reserva del archivo." });

  const access = await loadOrderForAccess({ supabaseAdmin, orderId, userId: user.id, role: profile.role });
  if (access.error) return access.error;
  const writeAccessError = await authorizeOrderAssetWrite({ supabaseAdmin, order: access.order, role: profile.role, userId: user.id, category: fileRecord.category, action: "complete" });
  if (writeAccessError) return writeAccessError;

  const completed = await finalizeOrderFileCompletion({
    supabaseAdmin,
    fileRecord,
    failed: payload?.status === "failed",
    env,
  });
  if (completed.error || !completed.data) return internalError("No se pudo registrar el archivo.", "FILE_RECORD_CREATE_FAILED");
  if (completed.validationError) return jsonResponse(422, { error: "El comprobante no contiene una imagen compatible verificada." });
  if (completed.data.status === "failed") return jsonResponse(200, { file: completed.data });
  const previewStatus = await createPreviewAfterUpload({ supabaseAdmin, fileRecord: completed.data, env });
  const storedUrl = buildAssetReference({ provider: completed.data.provider, bucket: completed.data.bucket, objectKey: completed.data.object_key });
  return jsonResponse(200, { file: completed.data, storedUrl, previewStatus });
}

export async function handleImportRemoteFile(payload = {}, env = process.env) {
  const auth = await requireAuthenticated(env.authHeader, env);
  if (!auth.authorized) return auth.response;

  const mode = String(payload?.mode || "image").trim();
  if (mode !== "image") {
    return jsonResponse(400, { error: "Por ahora solo se pueden importar imagenes remotas." });
  }

  try {
    const imported = await fetchRemoteImage(payload?.url);
    return jsonResponse(200, imported);
  } catch {
    return jsonResponse(400, {
      error: "No se pudo importar el archivo remoto.",
      code: "REMOTE_FILE_IMPORT_FAILED",
    });
  }
}

const findCanonicalAssetRecord = async ({ supabaseAdmin, assetRef, bucket: requestedBucket, env = process.env }) => {
  const r2Bucket = getR2Config(env).bucket;
  const r2Ref = parseR2Url(assetRef, { allowedBucket: r2Bucket });
  const supabaseRef = parseSupabaseAssetRef(assetRef);
  if (r2Ref || supabaseRef) {
    const ref = r2Ref || supabaseRef;
    const provider = r2Ref ? "r2" : "supabase";
    const { data, error } = await supabaseAdmin
      .from("order_files")
      .select("*")
      .eq("provider", provider)
      .eq("bucket", ref.bucket)
      .eq("object_key", ref.key)
      .eq("status", "uploaded")
      .is("deleted_at", null);
    return { records: data, error };
  }

  const candidateBuckets = requestedBucket && ORDER_ASSET_BUCKETS.has(requestedBucket)
    ? [requestedBucket]
    : [...ORDER_ASSET_BUCKETS];
  const candidates = candidateBuckets
    .map((bucket) => ({ bucket, path: getStoragePathFromSupabaseUrl({ bucket, url: assetRef }) }))
    .filter((candidate) => candidate.path);
  if (candidates.length !== 1) return { records: [], error: null };
  const candidate = candidates[0];
  const { data, error } = await supabaseAdmin
    .from("order_files")
    .select("*")
    .eq("provider", "supabase")
    .eq("bucket", candidate.bucket)
    .eq("object_key", candidate.path)
    .eq("status", "uploaded")
    .is("deleted_at", null);
  return { records: data, error };
};

export async function handleResolveOrderAssetDownload(payload = {}, env = process.env) {
  const assetRef = String(payload?.assetRef || payload?.url || "").trim();
  const assetId = String(payload?.assetId || "").trim();
  const client = createSupabaseAdminClient(env);
  if (client.error) return client.error;
  const lookupClient = client.supabaseAdmin;

  // F1-05: the file and its order are read while the session is being verified, instead of one after the other.
  // Nothing read here is used or returned unless the session is valid: an invalid session gets the same 401/403 as
  // before, and the access rules below (order access, read validation, canonical path) are unchanged.
  const lookup = (async () => {
    if (!assetRef && !assetId) return { missingRef: true };
    let fileRecords;
    let error;
    if (assetId) {
      ({ data: fileRecords, error } = await lookupClient
        .from("order_files")
        .select("*")
        .eq("id", assetId)
        .eq("status", "uploaded")
        .is("deleted_at", null));
    } else {
      ({ records: fileRecords, error } = await findCanonicalAssetRecord({
        supabaseAdmin: lookupClient,
        assetRef,
        bucket: String(payload?.bucket || "").trim(),
        env,
      }));
    }
    if (error || !Array.isArray(fileRecords) || fileRecords.length !== 1) return { fileRecords, error };
    const orderRow = await readOrderRow(lookupClient, fileRecords[0].order_id);
    return { fileRecords, error, orderRow };
  })().catch((lookupError) => ({ error: lookupError }));

  const auth = await requireAuthenticated(env.authHeader, env, { supabaseAdmin: lookupClient });
  if (!auth.authorized) return auth.response;
  const { supabaseAdmin, user, profile } = auth;

  const { missingRef, fileRecords, error, orderRow } = await lookup;
  if (missingRef) return jsonResponse(400, { error: "Falta la referencia segura del archivo." });

  if (error) return internalError("No se pudo consultar el archivo.", "FILE_LOOKUP_FAILED");
  if (!Array.isArray(fileRecords) || fileRecords.length !== 1) {
    return jsonResponse(404, { error: "No se encontro el archivo." });
  }
  const fileRecord = fileRecords[0];
  const orderId = fileRecord.order_id;

  const access = await loadOrderForAccess({ supabaseAdmin, orderId, userId: user.id, role: profile.role, preloadedOrder: orderRow });
  if (access.error) return access.error;

  const readAccessError = validateOrderAssetAction({ order: access.order, role: profile.role, userId: user.id, category: fileRecord.category, action: "read" });
  if (readAccessError) return readAccessError;

  const variant = String(payload?.variant || "original");
  if (!["original", "preview"].includes(variant)) {
    return jsonResponse(400, { error: "La variante solicitada no es válida." });
  }
  if (!isCanonicalOrderAssetObjectKey({
    orderId: fileRecord.order_id,
    objectKey: fileRecord.object_key,
  })) {
    return jsonResponse(400, {
      error: "La ruta del archivo no pertenece de forma segura a la orden.",
      code: "INVALID_ASSET_PATH",
    });
  }
  if (variant === "preview" && payload?.download === true) {
    return jsonResponse(400, { error: "La vista previa no admite descarga." });
  }

  const expiresIn = Math.max(60, Math.min(Number(payload?.expiresIn) || DEFAULT_SIGNED_URL_TTL, DEFAULT_SIGNED_URL_TTL));
  let objectKey = fileRecord.object_key;
  let contentType = fileRecord.content_type || fileRecord.mime_type || "";
  const storedName = fileRecord.original_filename || fileRecord.object_key.split("/").pop() || "archivo";
  let downloadName = getDownloadName(payload?.downloadName, storedName);
  const signSupabaseUrl = (key) => supabaseAdmin.storage
    .from(fileRecord.bucket)
    .createSignedUrl(key, expiresIn, { download: payload?.download === true ? downloadName : false });
  let signed = null;

  if (variant === "preview") {
    if (isDesignerPreviewableRaster(fileRecord)) {
      // Storage only signs what exists: when the light variant is already there, asking for its link is enough.
      if (fileRecord.provider === "supabase") {
        const { data } = await signSupabaseUrl(getDesignerPreviewObjectPath({
          orderId, provider: fileRecord.provider, bucket: fileRecord.bucket, objectKey: fileRecord.object_key,
        }));
        signed = data?.signedUrl ? data : null;
      }
      try {
        if (!signed) ({ objectKey } = await ensureDesignerPreviewStored({ supabaseAdmin, fileRecord, env }));
        contentType = "image/webp";
        downloadName = `${downloadName}.webp`;
      } catch (previewError) {
        const tooLarge = ["PREVIEW_SOURCE_TOO_LARGE", "PREVIEW_OUTPUT_TOO_LARGE"].includes(previewError?.code);
        return jsonResponse(tooLarge ? 413 : 422, {
          error: "No se pudo preparar la vista previa. Inténtalo nuevamente o abre el archivo original.",
          code: previewError?.code || "DESIGNER_PREVIEW_FAILED",
        });
      }
    }
    // Files without a light variant (PDF, payment receipts, formats such as AI or PSD) are served as the original.
    // Viewers already fall back to it, so answering 415 only cost an extra request and a red console error on an
    // expected situation.
  }

  if (fileRecord.provider === "supabase") {
    if (!signed) ({ data: signed } = await signSupabaseUrl(objectKey));
    if (!signed?.signedUrl) return internalError("No se pudo generar el enlace temporal.", "SIGNED_DOWNLOAD_CREATE_FAILED");
    return jsonResponse(200, { url: signed.signedUrl, expiresIn, assetRef: buildSupabaseAssetRef({ bucket: fileRecord.bucket, key: fileRecord.object_key }) });
  }

  return jsonResponse(200, {
    url: presignR2Url({
      method: "GET",
      bucket: fileRecord.bucket,
      key: objectKey,
      expiresIn,
      downloadName,
      contentType,
      inline: payload?.download !== true,
      env,
    }),
    expiresIn,
    assetRef: buildR2Url({ bucket: fileRecord.bucket, key: fileRecord.object_key }),
  });
}

// Kept during the release window for callers which still send a legacy URL.
// Unlike the old implementation it never returns caller-controlled URLs.
export async function handleFileDownloadUrl(payload = {}, env = process.env) {
  return handleResolveOrderAssetDownload(payload, env);
}

export async function handleAdminDeleteOrderWithFiles(payload = {}, env = process.env) {
  const envResult = getSupabaseAdminEnv(env);
  if (envResult.error) return envResult.error;
  const { supabaseUrl, serviceRoleKey } = envResult;

  const auth = await requireAdmin(env.authHeader, env);
  if (!auth.authorized) return jsonResponse(auth.status || 403, { error: auth.error, code: auth.code });

  const orderId = String(payload?.orderId || "").trim();
  if (!orderId) return jsonResponse(400, { error: "Falta orderId." });

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();

  if (orderError || !order) return jsonResponse(404, { error: "No se encontro la orden." });

  const { data: orderFiles, error: filesError } = await supabaseAdmin
    .from("order_files")
    .select("*")
    .eq("order_id", orderId)
    .is("deleted_at", null);

  if (filesError) {
    return internalError("No se pudieron consultar los archivos de la orden.", "ORDER_FILES_LOOKUP_FAILED");
  }

  const supabaseTargets = [
    ...collectLegacySupabaseTargets(order),
    ...(orderFiles || [])
      .filter((file) => file.provider === "supabase")
      .map((file) => ({ bucket: file.bucket, path: file.object_key })),
  ];
  const r2Targets = [
    ...collectLegacyR2Targets(order),
    ...(orderFiles || []).filter((file) => file.provider === "r2"),
  ];

  const supabasePrefixResult = await removeSupabasePrefixesForOrder({ supabaseAdmin, orderId });
  const supabaseResult = await removeSupabaseTargets({ supabaseAdmin, targets: supabaseTargets });
  const r2Result = await removeR2Targets({ targets: r2Targets, env });
  const errors = [...supabasePrefixResult.errors, ...supabaseResult.errors, ...r2Result.errors];
  const filesDeleted = supabasePrefixResult.removed + supabaseResult.removed + r2Result.removed;

  if (errors.length > 0) {
    await supabaseAdmin.from("order_delete_audit").insert({
      order_id: orderId,
      deleted_by: auth.user.id,
      client_name: order.client_name,
      order_created_at: order.created_at,
      files_deleted: filesDeleted,
      storage_errors: errors,
      delete_status: "skipped_storage_error",
    });
    return jsonResponse(409, {
      error: "No se elimino la orden porque hubo errores borrando archivos.",
      code: "ORDER_FILE_DELETE_FAILED",
    });
  }

  await supabaseAdmin
    .from("order_files")
    .update({ status: "deleted", deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("order_id", orderId);

  await supabaseAdmin.from("notifications").delete().eq("order_id", orderId);

  const { error: deleteError } = await supabaseAdmin
    .from("orders")
    .delete()
    .eq("id", orderId);

  if (deleteError) {
    await supabaseAdmin.from("order_delete_audit").insert({
      order_id: orderId,
      deleted_by: auth.user.id,
      client_name: order.client_name,
      order_created_at: order.created_at,
      files_deleted: filesDeleted,
      storage_errors: [{ provider: "database", message: deleteError.message }],
      delete_status: "failed",
    });
    return internalError("Los archivos se borraron, pero no se pudo eliminar la orden.", "ORDER_DELETE_FAILED");
  }

  await supabaseAdmin.from("order_delete_audit").insert({
    order_id: orderId,
    deleted_by: auth.user.id,
    client_name: order.client_name,
    order_created_at: order.created_at,
    files_deleted: filesDeleted,
    storage_errors: [],
    delete_status: "deleted",
  });

  return jsonResponse(200, { deleted: true, order_id: orderId, files_deleted: filesDeleted });
}
