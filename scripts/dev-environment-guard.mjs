import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadEnv } from "vite";
import { PRODUCTION_SUPABASE_HOST } from "./validate-supabase-client-env.mjs";

const TRUE_VALUES = new Set(["1", "true", "yes"]);
const isEnabled = (value) => TRUE_VALUES.has(String(value ?? "").trim().toLowerCase());

/**
 * Classifies where a Supabase URL points without ever echoing the URL itself.
 * @returns {"missing" | "invalid" | "production" | "local" | "remote"}
 */
export function classifySupabaseTarget(value, { productionHost = PRODUCTION_SUPABASE_HOST } = {}) {
  const raw = String(value ?? "").trim();
  if (!raw) return "missing";

  let hostname;
  try {
    hostname = new URL(raw).hostname.toLowerCase();
  } catch {
    return "invalid";
  }

  if (hostname === productionHost.toLowerCase()) return "production";
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]") return "local";
  return "remote";
}

/**
 * Decides whether a local development session may start.
 *
 * Default is "warn" so today's workflow keeps working until the staging project
 * exists. Set NEONPRINT_DEV_STRICT=1 to turn the warning into a hard stop, and
 * ALLOW_PRODUCTION_DEV=1 to acknowledge a deliberate, one-off production session.
 */
export function evaluateDevEnvironment(env, { productionHost = PRODUCTION_SUPABASE_HOST } = {}) {
  const strict = isEnabled(env?.NEONPRINT_DEV_STRICT);
  const acknowledged = isEnabled(env?.ALLOW_PRODUCTION_DEV);

  const targets = {
    VITE_SUPABASE_URL: classifySupabaseTarget(env?.VITE_SUPABASE_URL, { productionHost }),
    SUPABASE_URL: classifySupabaseTarget(env?.SUPABASE_URL, { productionHost }),
  };
  const productionVars = Object.entries(targets)
    .filter(([, kind]) => kind === "production")
    .map(([name]) => name);

  const hasServiceRole = Boolean(String(env?.SUPABASE_SERVICE_ROLE_KEY ?? "").trim());
  const messages = [];

  if (productionVars.length === 0) {
    return { level: "ok", targets, productionVars, messages };
  }

  messages.push(
    `Esta sesion de desarrollo apunta a la base de datos de PRODUCCION (${productionVars.join(", ")}).`,
  );
  if (productionVars.includes("SUPABASE_URL") && hasServiceRole) {
    messages.push(
      "Los handlers locales de /api usan SUPABASE_SERVICE_ROLE_KEY: cualquier accion de admin, borrado o purga afecta datos reales.",
    );
  }
  messages.push("Usa el proyecto de staging en .env.local (ver docs/environments.md).");

  if (strict && !acknowledged) {
    messages.push("Bloqueado por NEONPRINT_DEV_STRICT=1. Para continuar a proposito: ALLOW_PRODUCTION_DEV=1.");
    return { level: "block", targets, productionVars, messages };
  }
  if (strict && acknowledged) {
    messages.push("Continuando porque ALLOW_PRODUCTION_DEV=1 reconoce el riesgo.");
  } else {
    messages.push("Para bloquear esto por defecto: NEONPRINT_DEV_STRICT=1.");
  }
  return { level: "warn", targets, productionVars, messages };
}

export function runDevEnvironmentGuard({
  mode = "development",
  root = process.cwd(),
  processEnv = process.env,
  log = console,
} = {}) {
  const env = { ...loadEnv(mode, root, ""), ...processEnv };
  const result = evaluateDevEnvironment(env);

  if (result.level === "ok") return result;

  const banner = "=".repeat(72);
  const write = result.level === "block" ? log.error : log.warn;
  write.call(log, `\n${banner}\n  ATENCION: ENTORNO DE DESARROLLO APUNTA A PRODUCCION\n${banner}`);
  for (const message of result.messages) write.call(log, `  - ${message}`);
  write.call(log, `${banner}\n`);
  return result;
}

const scriptPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (scriptPath && import.meta.url === pathToFileURL(scriptPath).href) {
  const { level } = runDevEnvironmentGuard();
  if (level === "block") process.exit(1);
}
