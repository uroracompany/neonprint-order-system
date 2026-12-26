// What the migration of Producción must keep. The behaviour is in supabase/tests/production_room.sql.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PRINT_TYPES } from "../utils/constants";

const NAME = "20261226130000_production_types_printers_leader.sql";
const DTF_NAME = "20261226190000_dtf_printers.sql";
const migration = readFileSync(resolve("supabase/migrations", NAME), "utf8");
const reverse = readFileSync(resolve("supabase/rollback", NAME), "utf8");
const namesOf = (sql, pattern) => [...new Set([...sql.matchAll(pattern)].map((match) => match[1]))];
const COMMANDS = ["start_production_file", "assign_production_printer", "set_production_file_type", "set_production_area_leader", "save_production_printer"];

describe("migration of the types, the printers and the leader", () => {
  it("knows the same types as the screens", () => {
    const latest = readFileSync(resolve("supabase/migrations", DTF_NAME), "utf8");
    const [table, files] = [...latest.matchAll(/check \(print_type in \(([^)]+)\)\)/g)].map((match) => match[1].replaceAll("'", "").split(", "));
    expect(table).toEqual(PRINT_TYPES.map((type) => type.code));
    expect(files).toEqual(table);
  });

  it("does not lose anything that is saved", () => {
    expect(migration).not.toMatch(/\bdrop (table|column)\b|\btruncate\b|\bdelete from\b/i);
  });

  it("lets nobody write the printers but through its commands, which fix their search_path", () => {
    expect(migration).toContain("alter table public.production_printers enable row level security");
    expect(migration).not.toMatch(/grant [^;]*(insert|update|delete|all)[^;]*production_printers/i);
    COMMANDS.forEach((name) => {
      const start = migration.indexOf(`create function public.${name}(`);
      expect(start, name).toBeGreaterThan(0);
      expect(migration.slice(start, migration.indexOf("as $$", start)), name).toContain("set search_path = ''");
    });
  });

  it("closes its functions to who has not signed in", () => {
    COMMANDS.forEach((name) => expect(migration).toMatch(new RegExp(`revoke [^;]*${name}[^;]*from [^;]*anon`)));
  });

  it("has a reverse step for everything it added", () => {
    namesOf(migration, /create (?:function|table) ((?:public|private)\.\w+)/g).forEach((name) => expect(reverse, name).toContain(name));
    ["leader_id", "print_type", "printer_id", "machine_started_at"].forEach((column) => expect(reverse, column).toContain(column));
  });
});
