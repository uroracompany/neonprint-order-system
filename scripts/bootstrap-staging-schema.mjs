import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PRODUCTION_SUPABASE_HOST } from "./validate-supabase-client-env.mjs";

const PRODUCTION_PROJECT_REF = PRODUCTION_SUPABASE_HOST.split(".")[0];

/**
 * Refuses anything that could be the production database. The connection string
 * is never echoed back in error messages.
 */
export function assertSafeStagingTarget(connectionString, { productionRef = PRODUCTION_PROJECT_REF } = {}) {
  const raw = String(connectionString ?? "").trim();
  if (!raw) throw new Error("STAGING_DATABASE_URL is required.");

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("STAGING_DATABASE_URL must be a valid postgres:// URL.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("STAGING_DATABASE_URL must use the postgres:// protocol.");
  }

  const haystack = `${url.hostname} ${decodeURIComponent(url.username)} ${url.pathname}`.toLowerCase();
  if (haystack.includes(productionRef.toLowerCase())) {
    throw new Error("Refusing to bootstrap: the target looks like the PRODUCTION project.");
  }
  return url.hostname;
}

/** Migration versions as the Supabase CLI records them (file name up to the first underscore). */
export function listMigrationVersions(fileNames) {
  const entries = fileNames
    .filter((name) => name.endsWith(".sql"))
    .map((name) => {
      const base = name.slice(0, -".sql".length);
      const separator = base.indexOf("_");
      return separator < 0
        ? { version: base, name: "" }
        : { version: base.slice(0, separator), name: base.slice(separator + 1) };
    })
    .filter((entry) => /^\d+$/.test(entry.version))
    .sort((a, b) => a.version.localeCompare(b.version) || a.name.localeCompare(b.name));
  return entries;
}

export async function bootstrapStagingSchema({
  connectionString,
  root = process.cwd(),
  confirm = false,
  log = console,
} = {}) {
  const host = assertSafeStagingTarget(connectionString);
  if (!confirm) {
    throw new Error("Pass --confirm-empty-staging to acknowledge the target is a NEW, EMPTY staging project.");
  }

  const schemaSql = await readFile(resolve(root, "supabase/baseline/schema.sql"), "utf8");
  const migrations = listMigrationVersions(await readdir(resolve(root, "supabase/migrations")));

  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const existing = await client.query(
      "select count(*)::int as n from pg_tables where schemaname = 'public'",
    );
    if (existing.rows[0].n > 0) {
      throw new Error("Refusing to bootstrap: the target already has tables in the public schema.");
    }

    log.log(`Applying baseline to ${host} (${migrations.length} migrations will be marked as applied)...`);
    await client.query("begin");
    await client.query(schemaSql);
    await client.query("create schema if not exists supabase_migrations");
    await client.query(
      "create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)",
    );
    for (const { version, name } of migrations) {
      await client.query(
        "insert into supabase_migrations.schema_migrations (version, name) values ($1, $2) on conflict (version) do nothing",
        [version, name],
      );
    }
    await client.query("commit");
    log.log("Baseline applied. Future migrations can now be applied with `supabase db push`.");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

const scriptPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (scriptPath && import.meta.url === pathToFileURL(scriptPath).href) {
  try {
    await bootstrapStagingSchema({
      connectionString: process.env.STAGING_DATABASE_URL,
      confirm: process.argv.includes("--confirm-empty-staging"),
    });
  } catch (error) {
    console.error(`bootstrap-staging-schema: ${error.message}`);
    process.exit(1);
  }
}
