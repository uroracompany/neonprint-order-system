import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(resolve("supabase/migrations/20260831113000_admin_client_directory_v2_lifecycle.sql"), "utf8");

describe("client retirement notifications", () => {
  it("uses the versioned directory RPC with lifecycle state and administrator protection", () => {
    expect(migration).toContain("create or replace function public.admin_list_clients_v2");
    expect(migration).toContain("client.deleted_at");
    expect(migration).toContain("security invoker");
    expect(migration).toContain("if not public.current_profile_is_admin()");
    expect(migration).toContain("public.admin_list_clients(");
  });

});
