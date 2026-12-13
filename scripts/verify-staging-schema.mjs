import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertSafeStagingTarget } from "./bootstrap-staging-schema.mjs";

// Counts observed in the production catalog on 2026-12-13 (see supabase/README.md).
export const EXPECTED_COUNTS = {
  tables: 42,
  functions: 312,
  triggers: 54,
  indexes: 171,
  policies_public: 64,
  policies_storage: 10,
  buckets: 3,
  publication_tables: 11,
  sequences: 2,
  migrations_marked_applied: 206, // 208 files, but three share version 20260613
};

const COUNT_QUERY = `
select 'tables' k, count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')
union all select 'functions', count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
union all select 'triggers', count(*)::int from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal
union all select 'indexes', count(*)::int from pg_indexes where schemaname='public'
union all select 'policies_public', count(*)::int from pg_policies where schemaname='public'
union all select 'policies_storage', count(*)::int from pg_policies where schemaname='storage'
union all select 'buckets', count(*)::int from storage.buckets
union all select 'publication_tables', count(*)::int from pg_publication_tables where schemaname='public'
union all select 'sequences', count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='S'
union all select 'migrations_marked_applied', count(*)::int from supabase_migrations.schema_migrations`;

export function compareCounts(actual, expected = EXPECTED_COUNTS) {
  return Object.entries(expected).map(([key, want]) => ({
    key,
    want,
    got: actual[key] ?? null,
    ok: actual[key] === want,
  }));
}

export async function verifyStagingSchema({ connectionString, log = console } = {}) {
  const host = assertSafeStagingTarget(connectionString);
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows } = await client.query(COUNT_QUERY);
    const actual = Object.fromEntries(rows.map((row) => [row.k, row.n]));
    const results = compareCounts(actual);
    log.log(`Schema check against ${host}`);
    for (const { key, want, got, ok } of results) {
      log.log(`${ok ? "OK      " : "MISMATCH"} ${key}: expected ${want}, got ${got}`);
    }
    return results.every((result) => result.ok);
  } finally {
    await client.end();
  }
}

const scriptPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (scriptPath && import.meta.url === pathToFileURL(scriptPath).href) {
  try {
    const ok = await verifyStagingSchema({ connectionString: process.env.STAGING_DATABASE_URL });
    process.exit(ok ? 0 : 2);
  } catch (error) {
    console.error(`verify-staging-schema: ${error.message}`);
    process.exit(1);
  }
}
