// What the migration of Entrega must keep. The behaviour is in supabase/tests/order_handover.sql.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_HANDOVER_COMMENT, MAX_PERSON_NAME } from "../utils/handover";

const NAME = "20261226140000_order_handover.sql";
const migration = readFileSync(resolve("supabase/migrations", NAME), "utf8").replace(/\r/g, "");
const reverse = readFileSync(resolve("supabase/rollback", NAME), "utf8");
const COMMANDS = ["deliver_order", "acknowledge_order_handover", "get_delivery_corrections"];

describe("migration of who hands an order over", () => {
  it("closes its functions to who has not signed in, and fixes their search_path", () => {
    COMMANDS.forEach((name) => {
      const start = migration.indexOf(`create function public.${name}(`);
      expect(migration.slice(start, migration.indexOf("as $$", start)), name).toContain("set search_path = ''");
      expect(migration).toMatch(new RegExp(`revoke all on function public\\.${name}\\([^;]*from public, anon;`));
    });
  });

  it("lets nobody write who handed it over but through its commands", () => {
    expect(migration).not.toMatch(/grant [^;]*(insert|update|delete|all)[^;]*delivery_confirmations/i);
    expect(migration).not.toMatch(/create policy [^;]* for (insert|update|delete|all)/i);
  });

  it("accepts names and comments as long as the window does", () => {
    expect(migration).toContain(`char_length(v_other) > ${MAX_PERSON_NAME} or char_length(v_receiver) > ${MAX_PERSON_NAME}`);
    expect(migration).toContain(`char_length(v_comment) > ${MAX_HANDOVER_COMMENT}`);
  });

  it("does not lose anything that is saved, and can be undone", () => {
    expect(migration).not.toMatch(/\bdrop (table|column)\b|\btruncate\b|\bdelete from\b/i);
    [...COMMANDS, "can_collect_invoice", "receiver_type", "receiver_name", "acknowledged_at"].forEach((name) => expect(reverse, name).toContain(name));
  });
});
