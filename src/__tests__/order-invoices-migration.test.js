// What the migrations of the invoices must keep: it only adds. The behaviour is in supabase/tests/order_invoices.sql.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (folder) => readdirSync(resolve(`supabase/${folder}`)).filter((name) => /^202612251\d+_order_invoices/.test(name)).sort()
  .map((name) => readFileSync(resolve(`supabase/${folder}`, name), "utf8")).join("\n");
const migration = read("migrations");
const reverse = read("rollback");
const codeMigration = readFileSync(resolve("supabase/migrations/20261226041000_invoice_billing_code.sql"), "utf8");
const codeReverse = readFileSync(resolve("supabase/rollback/20261226041000_invoice_billing_code.sql"), "utf8");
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

describe("migration of the billing code", () => {
  const FUNCTION = /create (?:or replace )?function ((?:public|private)\.\w+)/g;

  it("collects only with the code, and sends what was paid by WhatsApp only with its photo", () => {
    expect(codeMigration).toMatch(/if v_code is null then raise exception/);
    expect(codeMigration).toMatch(/create trigger trg_require_invoice_receipt/);
  });

  it("fixes the search_path of every function, and closes the new ones to who has not signed in", () => {
    codeMigration.split(FUNCTION).filter((_, index) => index && index % 2 === 0).forEach((text) => expect(text.slice(0, text.indexOf("as $$"))).toMatch(/set search_path = '(public)?'/));
    ["collect_order_invoice", "change_invoice_billing_code", "settle_invoiced_credits"].forEach((name) => expect(codeMigration).toMatch(new RegExp(`revoke [^;]*public\\.${name}\\([^;]*from public, anon`)));
  });

  it("has a reverse step for everything it changed", () => {
    namesOf(codeMigration, FUNCTION).forEach((name) => expect(codeReverse).toContain(name.split(".")[1]));
    expect(codeReverse).toContain("receipt_file_id");
  });
});

describe("migration of the marks of a new invoice", () => {
  const marks = readFileSync(resolve("supabase/migrations/20261226050000_new_invoice_receipts.sql"), "utf8");
  const marksReverse = readFileSync(resolve("supabase/rollback/20261226050000_new_invoice_receipts.sql"), "utf8");

  it("only adds, closed to the application, and has its reverse step", () => {
    expect(marks).not.toMatch(/create or replace|^\s*drop /im);
    expect(marks).toContain("security definer set search_path = ''");
    expect(marks).toMatch(/revoke all on function private\.record_new_invoice_receipts\(\) from public, anon, authenticated/);
    ["order_invoices_new_receipts", "record_new_invoice_receipts"].forEach((name) => expect(marksReverse).toContain(name));
  });
});
