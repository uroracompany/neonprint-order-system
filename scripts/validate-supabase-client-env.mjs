import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadEnv } from "vite";

export const PRODUCTION_SUPABASE_HOST = "dnzouxbbmkgcpyvexmoy.supabase.co";

function readJwtRole(value) {
  const parts = value.split(".");
  if (parts.length !== 3 || !parts[1]) return null;

  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

function isEnabledFlag(value) {
  return ["1", "true", "yes"].includes(String(value ?? "").trim().toLowerCase());
}

function isLoopbackHostname(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function validateSupabaseClientEnv(
  env,
  { deploymentEnv = env?.VERCEL_ENV, productionHost = PRODUCTION_SUPABASE_HOST } = {},
) {
  const supabaseUrl = String(env?.VITE_SUPABASE_URL ?? "").trim();
  const clientKey = String(env?.VITE_SUPABASE_ANON_KEY ?? "").trim();

  if (!supabaseUrl) {
    throw new Error("VITE_SUPABASE_URL is required to build the Supabase client.");
  }
  if (!clientKey) {
    throw new Error("VITE_SUPABASE_ANON_KEY is required to build the Supabase client.");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    throw new Error("VITE_SUPABASE_URL must be a valid absolute URL.");
  }

  const isProduction = deploymentEnv === "production";
  const localHttpAllowed = !isProduction && parsedUrl.protocol === "http:" && isLoopbackHostname(parsedUrl.hostname);
  if (parsedUrl.protocol !== "https:" && !localHttpAllowed) {
    throw new Error("VITE_SUPABASE_URL must use HTTPS outside local development.");
  }
  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash || parsedUrl.pathname !== "/") {
    throw new Error("VITE_SUPABASE_URL must be a project URL without credentials, path, query, or fragment.");
  }

  if (isProduction && parsedUrl.hostname !== productionHost) {
    throw new Error(`Production VITE_SUPABASE_URL must target ${productionHost}.`);
  }

  // Preview deployments should never read or write production data. This is
  // opt-in (ENFORCE_PREVIEW_ISOLATION=1) until a staging Supabase project is
  // wired into Vercel's Preview scope, so existing Preview builds keep working.
  if (deploymentEnv === "preview" && parsedUrl.hostname === productionHost) {
    if (isEnabledFlag(env?.ENFORCE_PREVIEW_ISOLATION)) {
      throw new Error("Preview VITE_SUPABASE_URL must not target the production Supabase project.");
    }
    console.warn("[env] Preview build targets the production Supabase project. Set ENFORCE_PREVIEW_ISOLATION=1 once staging exists.");
  }

  if (clientKey.startsWith("sb_secret_")) {
    throw new Error("VITE_SUPABASE_ANON_KEY must be a public anon/publishable key, never a secret key.");
  }

  const jwtRole = readJwtRole(clientKey);
  if (jwtRole === "service_role") {
    throw new Error("VITE_SUPABASE_ANON_KEY cannot contain a service-role key.");
  }
  const isPublishableKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(clientKey);
  if (!isPublishableKey && jwtRole !== "anon") {
    throw new Error("VITE_SUPABASE_ANON_KEY must be a Supabase publishable key or legacy anon JWT.");
  }

  return true;
}

export function validateViteSupabaseClientEnv({ mode = "production", root = process.cwd(), processEnv = process.env } = {}) {
  const loadedEnv = loadEnv(mode, root, "VITE_");
  validateSupabaseClientEnv({ ...loadedEnv, ...processEnv }, { deploymentEnv: processEnv.VERCEL_ENV });
}

const scriptPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (scriptPath && import.meta.url === pathToFileURL(scriptPath).href) {
  validateViteSupabaseClientEnv();
  console.log("Supabase client build configuration is valid.");
}
