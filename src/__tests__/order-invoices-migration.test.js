// What the migrations of the invoices must keep: it only adds. The behaviour is in supabase/tests/order_invoices.sql.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (folder) => readdirSync(resolve(`supabase/${folder}`)).filter((name) => /^202612251\d+_order_invoices/.test(name)).sort()
  .map((name) => readFileSync(resolve(`supabase/${folder}`, name), "utf8")).join("\n");
const migration = read("migrations");
const reverse = read("rollback");
const namesOf = (sql, pattern) => [...sql.matchAll(pattern)].map((match) => match[1]);

describe("migration of the invoices", () => {
  it("changes no function, table or trigger that already existed", () => {
    expect(migration).not.toMatch(/create or replace/i);
    expect(migration).not.toMatch(/^\s*drop /im);
    const created = namesOf(migration, /create table (public\.\w+)/g);
    expect(created).toHaveLength(4);
    namesOf(migration, /alter table (public\.\w+)/g).forEach((table) => expect(created).toContain(table));
  });

  it("is off until Administración turns it on", () => {
    expect(migration).toMatch(/invoice_flow_enabled\(\)[\s\S]{0,300}limit 1\), false\)/);
    expect(migration).not.toMatch(/insert into public\.invoice_flow_changes\(enabled, changed_by\) values \(true/);
  });

  it("lets nobody write the tables, and every function fixes its search_path", () => {
    expect(migration).not.toMatch(/grant (insert|update|delete|all)[^;]*order_invoice/);
    namesOf(migration, /create table (public\.\w+)/g).forEach((table) => expect(migration).toContain(`alter table ${table} enable row level security`));
    const functions = migration.split(/create function /).slice(1).map((text) => text.slice(0, text.indexOf("as $$")));
    functions.forEach((head) => expect(head).toContain("set search_path = ''"));
  });

  it("has a reverse step that takes away everything it added", () => {
    namesOf(migration, /create table (public\.\w+)/g).forEach((table) => expect(reverse).toContain(table));
    namesOf(migration, /create function ((?:public|private)\.\w+)/g).forEach((name) => expect(reverse).toContain(name));
  });
});
