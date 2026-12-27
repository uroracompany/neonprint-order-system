// @vitest-environment node

import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PRODUCTION_SUPABASE_HOST } from "../validate-supabase-client-env.mjs";
import {
  assertSafeStagingTarget,
  BASELINE_FILES,
  bootstrapStagingSchema,
  isInBaseline,
  listMigrationVersions,
} from "../bootstrap-staging-schema.mjs";
import { compareCounts, findMissingMigrations } from "../verify-staging-schema.mjs";

const productionRef = PRODUCTION_SUPABASE_HOST.split(".")[0];

describe("assertSafeStagingTarget", () => {
  it("accepts a different project and returns only its host", () => {
    expect(assertSafeStagingTarget("postgresql://postgres:pw@db.stagingref123.supabase.co:5432/postgres"))
      .toBe("db.stagingref123.supabase.co");
  });

  it.each([
    `postgresql://postgres:pw@db.${productionRef}.supabase.co:5432/postgres`,
    `postgresql://postgres.${productionRef}:pw@aws-0-region.pooler.supabase.com:6543/postgres`,
  ])("refuses anything that looks like production without echoing it", (value) => {
    let error;
    try {
      assertSafeStagingTarget(value);
    } catch (caught) {
      error = caught;
    }
    expect(error?.message).toMatch(/PRODUCTION/);
    expect(error.message).not.toContain(productionRef);
    expect(error.message).not.toContain("pw");
  });

  it.each(["", "   ", "not a url", "https://example.com/db"])("rejects invalid input %j", (value) => {
    expect(() => assertSafeStagingTarget(value)).toThrow();
  });
});

describe("listMigrationVersions", () => {
  it("derives CLI versions from file names and ignores non-SQL files", () => {
    expect(listMigrationVersions(["20260613_b.sql", "20260612140821_a.sql", "README.md", "notes.txt"])).toEqual([
      { file: "20260612140821_a.sql", version: "20260612140821", name: "a" },
      { file: "20260613_b.sql", version: "20260613", name: "b" },
    ]);
  });

  it("covers every real migration file", () => {
    const files = readdirSync(resolve(process.cwd(), "supabase/migrations"));
    expect(listMigrationVersions(files).length).toBe(files.filter((f) => f.endsWith(".sql")).length);
  });
});

describe("what a new database gets", () => {
  const root = resolve(process.cwd(), "supabase");
  const pending = listMigrationVersions(readdirSync(resolve(root, "migrations"))).filter((migration) => !isInBaseline(migration));

  it("runs every migration that the baseline does not hold, instead of only marking it", () => {
    const baseline = BASELINE_FILES.map((file) => readFileSync(resolve(root, "baseline", file), "utf8")).join("\n");
    expect(baseline).not.toMatch(/create table (if not exists )?public\.order_invoices/i);
    expect(pending.map(({ name }) => name)).toContain("order_invoices_tables");
    expect(isInBaseline({ version: "20260613" })).toBe(true);
    expect(isInBaseline({ version: "20261214150000" })).toBe(false);
  });

  it("does not count on a transaction of their own, because all of them run in one", () => {
    const own = pending.filter(({ file }) => /^\s*(begin|commit)\s*;/im.test(readFileSync(resolve(root, "migrations", file), "utf8")));
    expect(own).toEqual([]);
  });
});

describe("verifyStagingSchema", () => {
  it("accepts a schema that grew and refuses one that is short", () => {
    expect(compareCounts({ tables: 51 }, { tables: 42 })[0].ok).toBe(true);
    expect(compareCounts({ tables: 41 }, { tables: 42 })[0].ok).toBe(false);
    expect(compareCounts({}, { tables: 42 })[0].ok).toBe(false);
  });

  it("names the migrations that are missing, also when the connector gave them another version", () => {
    const files = [{ file: "1_a.sql", version: "1", name: "a" }, { file: "2_b.sql", version: "2", name: "b" }, { file: "3_c.sql", version: "3", name: "c" }];
    expect(findMissingMigrations(files, [{ version: "1", name: "a" }, { version: "9", name: "b" }])).toEqual(["3_c.sql"]);
  });
});

describe("bootstrapStagingSchema", () => {
  it("requires explicit confirmation before touching a database", async () => {
    await expect(bootstrapStagingSchema({
      connectionString: "postgresql://postgres:pw@db.stagingref123.supabase.co:5432/postgres",
    })).rejects.toThrow(/confirm-empty-staging/);
  });
});

describe("baseline schema file", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/baseline/schema.sql"), "utf8");

  it("is structure only and contains no credentials or project URLs", () => {
    expect(sql).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}|sb_secret|sb_publishable|Bearer\s|https?:\/\//i);
    expect(sql).not.toContain(productionRef);
    expect(sql.match(/^insert into /gim)?.every((line) => line)).toBeTruthy();
    expect([...sql.matchAll(/^insert into ([\w.]+)/gim)].every((m) => m[1] === "storage.buckets")).toBe(true);
  });

  it("keeps the expected top-level objects", () => {
    expect((sql.match(/^create table public\./gim) || []).length).toBeGreaterThanOrEqual(40);
    expect(sql).toMatch(/create or replace function public\./i);
    expect(sql).toMatch(/enable row level security/i);
  });

  it("includes the private order broadcast policy production relies on", () => {
    expect(sql).toMatch(/create policy order_broadcast_select_own_topic on realtime\.messages/i);
    expect(sql).toContain("'orders:user:'::text");
  });
});
