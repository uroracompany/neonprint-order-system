import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261216140000_security_hardening_function_grants.sql", "utf8").replace(/\r\n/g, "\n");

describe("security hardening: function grants", () => {
  it("revokes EXECUTE on every public trigger function from public, anon and authenticated", () => {
    expect(sql).toMatch(/p\.prorettype = 'trigger'::regtype/);
    expect(sql).toContain("revoke execute on function %s from public, anon, authenticated");
    expect(sql).toMatch(/deptype = 'e'/);
  });

  it("closes the anonymous employee snapshot and the admin command to anon", () => {
    expect(sql).toMatch(/revoke execute on function public\.order_participant_snapshot\(uuid\) from public, anon;/);
    expect(sql).toMatch(/revoke execute on function public\.admin_return_completed_to_quote_command\([^)]*\) from public, anon;/);
  });

  it("pins an empty search_path on the four mutable helpers", () => {
    for (const fn of ["normalize_payment_status_value(text)", "notification_order_status_label(text)", "parse_order_receivable_amount(anyelement)", "set_credit_custom_reminders_updated_at()"]) {
      expect(sql).toContain(`alter function public.${fn} set search_path = '';`);
    }
  });
});
