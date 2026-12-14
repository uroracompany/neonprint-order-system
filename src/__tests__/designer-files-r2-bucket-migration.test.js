import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(resolve("supabase/migrations/20261215110000_designer_files_accept_r2_bucket.sql"), "utf8").replace(/\r\n/g, "\n");

describe("designer file commands accept R2 uploads", () => {
  it("patches every designer function that pinned the bucket to order-docs", () => {
    for (const fn of ["designer_mutate_order_file", "designer_configure_order_file", "designer_send_order_to_quote_with_files"]) {
      expect(sql).toContain(`public.${fn}(`);
    }
  });

  it("widens only the bucket test: R2 rows (any bucket name) or the Supabase order-docs bucket", () => {
    expect(sql).toContain("(f.provider = ''r2'' or f.bucket = ''order-docs'')");
    const code = sql.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/uploaded_by|object_key|category/);
  });

  it("fails loudly instead of leaving the old predicate in place", () => {
    expect(sql).toContain("raise exception 'Could not patch %'");
  });
});
