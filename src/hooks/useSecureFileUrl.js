import { useState, useEffect, useCallback, useRef } from 'react';
import { resolveOrderAssetUrl, requiresOrderAssetGateway, openOrderAssetUrl } from '../utils/fileAccess';
import { getStoragePathFromPublicUrl } from '../utils/uploadOrderAsset';
import { toUserMessage } from '../utils/userFacingError';

const DEFAULT_EXPIRES_IN = 600;
const SIGNED_URL_REFRESH_MARGIN_MS = 30_000;
const urlCache = new Map();
const pendingUrlResolutions = new Map();

const normalizeExpiresIn = (value) => Math.max(60, Math.min(Number(value) || DEFAULT_EXPIRES_IN, DEFAULT_EXPIRES_IN));
const getCacheKey = (assetRef, { expiresIn, download, variant }) => `${assetRef}:${expiresIn}:${download}:${variant}`;

const getCachedEntry = (cacheKey) => {
  const entry = urlCache.get(cacheKey);
  if (!entry || entry.expiresAt <= Date.now()) {
    urlCache.delete(cacheKey);
    return null;
  }
  return entry;
};

const saveCachedEntry = (cacheKey, url, expiresIn) => {
  const entry = {
    url,
    expiresAt: Date.now() + Math.max(1_000, expiresIn * 1_000 - SIGNED_URL_REFRESH_MARGIN_MS),
  };
  urlCache.set(cacheKey, entry);
  return entry;
};

const resolveAndCacheUrl = (assetRef, cacheKey, expiresIn, download, variant) => {
  const cached = getCachedEntry(cacheKey);
  if (cached) return Promise.resolve(cached);

  const pending = pendingUrlResolutions.get(cacheKey);
  if (pending) return pending;

  const request = resolveOrderAssetUrl(assetRef, { expiresIn, download, variant })
    .then((resolved) => {
      if (!resolved) throw new Error("No se pudo resolver el archivo.");
      return saveCachedEntry(cacheKey, resolved, expiresIn);
    })
    .finally(() => {
      if (pendingUrlResolutions.get(cacheKey) === request) pendingUrlResolutions.delete(cacheKey);
    });

  pendingUrlResolutions.set(cacheKey, request);
  return request;
};

export const getSecureUrlRefreshDelay = (expiresIn = DEFAULT_EXPIRES_IN) => Math.max(1_000, normalizeExpiresIn(expiresIn) * 1_000 - SIGNED_URL_REFRESH_MARGIN_MS);

const getManagedAssetRef = (url = '') => {
  if (!url) return null;
  if (requiresOrderAssetGateway(url)) return url;
  const bucket = url.includes('/order-docs/') ? 'order-docs' : url.includes('/order-previews/') ? 'order-previews' : url.includes('/payment-invoice/') ? 'payment-invoice' : null;
  if (!bucket) return null;
  const path = getStoragePathFromPublicUrl({ bucket, url });
  return path ? `supabase://${bucket}/${encodeURI(path)}` : null;
};

export function useSecureFileUrl(url, options = {}) {
  const [resolvedUrl, setResolvedUrl] = useState(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState(null);
  const [cacheEntry, setCacheEntry] = useState(null);
  const requestIdRef = useRef(0);
  const expiresIn = normalizeExpiresIn(options.expiresIn);
  const download = options.download === true;
  const variant = options.variant === "preview" ? "preview" : "original";

  const resolve = useCallback(async ({ force = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (!url) { setResolvedUrl(null); setError(null); setLoading(false); setCacheEntry(null); return; }
    const assetRef = getManagedAssetRef(url);
    if (!assetRef) { setError('Archivo no reconocido'); setResolvedUrl(null); setLoading(false); setCacheEntry(null); return; }
    const cacheKey = getCacheKey(assetRef, { expiresIn, download, variant });
    if (force) urlCache.delete(cacheKey);
    const cached = getCachedEntry(cacheKey);
    if (cached) { setResolvedUrl(cached.url); setError(null); setLoading(false); setCacheEntry({ cacheKey, expiresAt: cached.expiresAt }); return; }
    setLoading(true); setError(null);
    try {
      const entry = await resolveAndCacheUrl(assetRef, cacheKey, expiresIn, download, variant);
      if (requestId !== requestIdRef.current) return;
      setResolvedUrl(entry.url); setCacheEntry({ cacheKey, expiresAt: entry.expiresAt });
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(toUserMessage(err, 'Error al resolver', { context: "useSecureFileUrl" }).message); setResolvedUrl(null); setCacheEntry(null);
    } finally { if (requestId === requestIdRef.current) setLoading(false); }
  }, [download, expiresIn, url, variant]);

  useEffect(() => { resolve(); return () => { requestIdRef.current += 1; }; }, [resolve]);
  useEffect(() => {
    if (!cacheEntry) return undefined;
    const timer = window.setTimeout(() => { urlCache.delete(cacheEntry.cacheKey); resolve(); }, Math.max(0, cacheEntry.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [cacheEntry, resolve]);

  return { resolvedUrl, loading, error, refresh: () => resolve({ force: true }), openInNewTab: (fileName) => openOrderAssetUrl({ url, fileName, download: false }), download: (fileName) => openOrderAssetUrl({ url, fileName, download: true }) };
}

/** Brings an image the person is about to open: its link and its light copy wait in the cache. A failure is not shown; opening it asks again. */
export async function prefetchSecureImage(url) {
  const assetRef = getManagedAssetRef(url || "");
  if (!assetRef) return;
  const cacheKey = getCacheKey(assetRef, { expiresIn: DEFAULT_EXPIRES_IN, download: false, variant: "preview" });
  if (getCachedEntry(cacheKey)) return;
  try {
    const entry = await resolveAndCacheUrl(assetRef, cacheKey, DEFAULT_EXPIRES_IN, false, "preview");
    new Image().src = entry.url;
  } catch { /* opening it asks again */ }
}

export async function resolveBatchSecureUrls(urls, options = {}) {
  const results = new Map(); const toResolve = new Map();
  const expiresIn = normalizeExpiresIn(options.expiresIn); const download = options.download === true;
  const variant = options.variant === "preview" ? "preview" : "original";
  urls.forEach(url => { const assetRef = getManagedAssetRef(url); if (!assetRef) results.set(url, null); else toResolve.set(url, assetRef); });
  const concurrencyLimit = 6; const entries = Array.from(toResolve.entries());
  for (let i = 0; i < entries.length; i += concurrencyLimit) {
    const batch = entries.slice(i, i + concurrencyLimit);
    await Promise.all(batch.map(async ([originalUrl, urlToResolve]) => {
      const cacheKey = getCacheKey(urlToResolve, { expiresIn, download, variant });
      const cached = getCachedEntry(cacheKey);
      if (cached) { results.set(originalUrl, cached.url); return; }
      try { const entry = await resolveAndCacheUrl(urlToResolve, cacheKey, expiresIn, download, variant); results.set(originalUrl, entry.url); } catch { results.set(originalUrl, null); } }));
  }
  return results;
}

export function clearSecureUrlCache() { urlCache.clear(); pendingUrlResolutions.clear(); }
