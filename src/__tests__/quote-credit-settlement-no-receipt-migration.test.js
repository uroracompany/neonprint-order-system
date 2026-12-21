import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

const migrationPath = readdirSync(resolve(process.cwd(), "supabase/migrations"))
  .filter((name) => name > "20261207150249_quote_cashier_payment_without_receipt.sql" && name.endsWith(".sql"))
  .sort()
  .find((name) => name.includes("credit") && name.includes("receipt"));
const migration = migrationPath
  ? readFileSync(resolve(process.cwd(), "supabase/migrations", migrationPath), "utf8").replace(/\r\n/g, "\n")
  : "";
const existingSettlement = readFileSync(resolve(process.cwd(), "supabase/migrations/20260901120000_simplify_credit_followup.sql"), "utf8");

describe("Caja no-receipt credit settlement migration", () => {
  it("replaces only the guarded implementation and keeps the public RPC contract", () => {
    expect(migrationPath).toBeTruthy();
    expect(migration).toMatch(/create\s+or\s+replace\s+function\s+public\.settle_credit_orders\s*\(\s*p_order_ids\s+uuid\[\]/i);
    expect(migration).toMatch(/returns\s+jsonb[\s\S]*?security\s+definer[\s\S]*?set\s+search_path\s*=\s*''/i);
    expect(migration).not.toContain("settle_credit_orders_before_cashier_assignment_gate");
    expect(migration).toContain("quote");
    expect(migration).toContain("accounts_receivable");
    expect(migration).toContain("for update");
    expect(migration).toMatch(/return\s+pg_catalog\.jsonb_build_object\([\s\S]*?'resolved_order_ids',\s*v_order_ids,[\s\S]*?'resolved_count',\s*pg_catalog\.cardinality\(v_order_ids\)/i);
  });

  it("uses a PostgreSQL 17-compatible same-client aggregate with original NULL semantics", () => {
    const settlementBody = migration.slice(migration.indexOf("create or replace function public.settle_credit_orders("));
    expect(settlementBody).toMatch(/min\s*\(\s*ar\.client_id::text\s*\)::uuid/i);
    expect(settlementBody).not.toMatch(/min\s*\(\s*ar\.client_id\s*\)/i);
    expect(settlementBody).toContain("ar.client_id is distinct from v_client_id");
    expect(settlementBody).toContain("ar.status = 'open'");
    expect(settlementBody).toContain("o.payment_status = 'credito'");
    expect(settlementBody).toContain("o.status <> 'cancelled'");
    expect(settlementBody).toContain("select pg_catalog.count(*) into v_count");
    expect(settlementBody).toContain("from public.accounts_receivable ar\n  join public.orders o on o.id = ar.order_id");
    expect(settlementBody).toContain("perform 1 from public.orders o where o.id = any(v_order_ids) order by o.id for update");
    expect(settlementBody).toContain("perform 1 from public.accounts_receivable ar where ar.order_id = any(v_order_ids) order by ar.order_id for update");
    expect(settlementBody).toContain("if not public.quote_has_uploaded_payment_receipt");
  });

  it("fails closed when the authenticated actor has no active Caja profile", () => {
    const settlementBody = migration.slice(migration.indexOf("create or replace function public.settle_credit_orders("));
    expect(settlementBody).toContain("where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null");
    expect(settlementBody).toContain("if v_actor is null or v_role is distinct from 'quote' then");

    const paymentBody = migration.slice(
      migration.indexOf("create or replace function public.quote_save_cashier_payment("),
      migration.indexOf("revoke all on function public.quote_save_cashier_payment("),
    );
    expect(paymentBody).toContain("if v_actor is null or v_role is null or v_role not in ('quote', 'admin') then");
  });

  it("writes exact per-order proof before paid-order triggers evaluate, in the settlement transaction", () => {
    const settlementBody = migration.slice(migration.indexOf("create or replace function public.settle_credit_orders("));
    const eventInsert = settlementBody.indexOf("insert into public.order_events");
    const paidOrderUpdate = settlementBody.indexOf("update public.orders\n    set payment_status = 'pagado'");
    expect(eventInsert).toBeGreaterThan(-1);
    expect(paidOrderUpdate).toBeGreaterThan(eventInsert);
    expect(settlementBody).toContain("v_payment_version timestamptz := pg_catalog.now()");
    expect(settlementBody).toContain("updated_at = v_payment_version");
    expect(settlementBody).toContain("payment_version");
    expect(settlementBody).toContain("invoice_number");
    expect(existingSettlement).toContain("credit_resolved");
    expect(migration).toContain("cashier_paid_without_receipt_is_current");
    expect(migration).toMatch(/revoke\s+all\s+on\s+function\s+public\.settle_credit_orders\(uuid\[\],\s*text,\s*text\)\s+from\s+public,\s*anon/i);
    expect(migration).toMatch(/grant\s+execute\s+on\s+function\s+public\.settle_credit_orders\(uuid\[\],\s*text,\s*text\)\s+to\s+authenticated/i);
  });

  it("checks payment proof only on paid financial writes and rejects stale proof versions", () => {
    const lifecycleBody = migration.slice(migration.indexOf("create or replace function public.enforce_invoice_assignment_lifecycle("));
    expect(lifecycleBody).toContain("create or replace function public.enforce_invoice_assignment_lifecycle()");
    expect(lifecycleBody).toContain("new.payment_status is distinct from old.payment_status");
    expect(lifecycleBody).toContain("new.invoice_number is distinct from old.invoice_number");
    expect(lifecycleBody).toContain("new.invoice_payment is distinct from old.invoice_payment");
    expect(lifecycleBody).toContain("v_requires_payment_proof");
    expect(lifecycleBody).toContain("new.updated_at is not distinct from old.updated_at");
    expect(lifecycleBody).toContain("order_has_cashier_confirmable_payment");
    const financialChangeCheck = lifecycleBody.slice(
      lifecycleBody.indexOf("v_financial_write :="),
      lifecycleBody.indexOf("v_requires_payment_proof := new.payment_status = 'pagado' and v_financial_write"),
    );
    expect(financialChangeCheck).not.toContain("updated_at");
  });

  it("requires invoice code for paid writes even when a receipt is verified", () => {
    const lifecycleBody = migration.slice(migration.indexOf("create or replace function public.enforce_invoice_assignment_lifecycle("));
    expect(lifecycleBody).toContain("if v_requires_payment_proof and not v_has_code then");
    expect(lifecycleBody).toContain("raise exception 'La orden pagada requiere un código de facturación.'");
    expect(lifecycleBody.indexOf("if v_requires_payment_proof and not v_has_code then"))
      .toBeLessThan(lifecycleBody.indexOf("v_has_verified_receipt := public.quote_has_uploaded_payment_receipt"));
  });

  it("rejects stale proof on a new paid financial transition", () => {
    const lifecycleBody = migration.slice(migration.indexOf("create or replace function public.enforce_invoice_assignment_lifecycle("));
    const proofCheck = lifecycleBody.slice(lifecycleBody.indexOf("if v_requires_payment_proof then"));
    expect(proofCheck).toContain("new.updated_at is not distinct from old.updated_at");
    expect(proofCheck).toContain("order_has_cashier_confirmable_payment(new.id, new.invoice_number, new.invoice_payment, new.updated_at)");
    expect(lifecycleBody).toContain("new.payment_status = 'pagado' and v_financial_write");
  });

  it("authorizes paid production through the latest trusted payment-proof version", () => {
    const authBody = migration.slice(
      migration.indexOf("create or replace function public.authorize_order_for_production("),
      migration.indexOf("revoke all on function public.authorize_order_for_production("),
    );
    expect(authBody).toMatch(/create or replace function public\.authorize_order_for_production\(\s*p_order_id uuid,\s*p_expected_updated_at timestamptz\s*\)/i);
    expect(authBody).toContain("v_profile_role is null or v_profile_role not in ('quote', 'admin')");
    expect(authBody).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(authBody).toContain("v_order.quote_id is distinct from v_actor");
    expect(authBody).toContain("v_order.operational_status = 'blocked'");
    expect(authBody).toContain("v_paid_payment_version");
    expect(authBody).toContain("e.event_type = 'cashier_paid_without_receipt'");
    expect(authBody).toContain("e.new_payment_status = 'pagado'");
    expect(authBody).toContain("e.changes->>'invoice_number' = nullif(btrim(coalesce(v_order.invoice_number, '')), '')");
    expect(authBody).toContain("e.changes->>'payment_version' ~ '^[0-9]+(\\.[0-9]+)?$'");
    expect(authBody).toContain("then (e.changes->>'payment_version')::numeric");
    expect(authBody).toContain("pg_catalog.to_timestamp((e.changes->>'payment_version')::double precision)");
    expect(authBody).toContain("order_has_cashier_confirmable_payment(v_order.id, v_order.invoice_number, v_order.invoice_payment, v_paid_payment_version)");
    expect(authBody).not.toContain("order_has_cashier_confirmable_payment(v_order.id, v_order.invoice_number, v_order.invoice_payment, v_order.updated_at)");
    expect(authBody).toContain("public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment)");
    expect(authBody).toContain("public.order_production_files");
    expect(authBody).toContain("public.production_areas");
    expect(authBody).toContain("production_authorized_at = now()");
    expect(authBody).toContain("'production_authorized'");
    expect(authBody).toContain("public.notify_many");
  });

  it("rejects an invalid non-null receipt before considering an older matching proof", () => {
    const authBody = migration.slice(
      migration.indexOf("create or replace function public.authorize_order_for_production("),
      migration.indexOf("revoke all on function public.authorize_order_for_production("),
    );
    const referenceGate = authBody.indexOf("if v_order.invoice_payment is not null then");
    const eventLookup = authBody.indexOf("from public.order_events e", referenceGate);
    expect(referenceGate).toBeGreaterThan(-1);
    expect(eventLookup).toBeGreaterThan(referenceGate);
    const nonNullReferenceBranch = authBody.slice(referenceGate, eventLookup);
    expect(nonNullReferenceBranch).toContain("if not public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment) then");
    expect(nonNullReferenceBranch).toContain("raise exception 'El comprobante registrado no es válido para esta orden.'");
    expect(authBody).toContain("elsif v_order.invoice_payment is null then");
    expect(authBody).toContain("if v_order.invoice_payment is not null then");
  });

  it("prevalidates explicit receipt URLs for every order and only retains verified stored receipts", () => {
    const settlementBody = migration.slice(migration.indexOf("create or replace function public.settle_credit_orders("));
    const preflight = settlementBody.indexOf("if v_receipt_url is not null then");
    const receivableWrite = settlementBody.indexOf("update public.accounts_receivable");
    expect(preflight).toBeGreaterThan(-1);
    expect(preflight).toBeLessThan(receivableWrite);
    expect(settlementBody).toContain("if not public.quote_has_uploaded_payment_receipt(v_order.id, v_receipt_url) then");
    expect(settlementBody).toContain("raise exception 'El comprobante no es válido para todas las órdenes seleccionadas.'");
    expect(settlementBody).toContain("elsif public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment) then");
    expect(settlementBody).toContain("v_invoice_payment := v_order.invoice_payment");
    expect(settlementBody).toContain("invoice_payment = v_invoice_payment");
    expect(settlementBody).toContain("if v_invoice_payment is null then");
    expect(settlementBody).toContain("v_invoice_payment := v_receipt_url");
    expect(settlementBody).toContain("elsif public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment) then");
    expect(settlementBody).toContain("else\n      v_invoice_payment := null;");
    expect(settlementBody).toContain("raise exception 'El comprobante no es válido para todas las órdenes seleccionadas.'");
  });

  it("keeps payment RPC from mutating invoice code and retains Caja ownership/version checks", () => {
    const paymentBody = migration.slice(
      migration.indexOf("create or replace function public.quote_save_cashier_payment("),
      migration.indexOf("revoke all on function public.quote_save_cashier_payment("),
    );
    expect(paymentBody).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(paymentBody).toContain("v_order.quote_id is distinct from v_actor");
    expect(paymentBody).toContain("v_order.invoice_number");
    expect(paymentBody).toContain("p_invoice_number");
    expect(paymentBody).not.toMatch(/set\s+invoice_number\s*=/i);
    expect(paymentBody).toContain("v_order.operational_status = 'blocked'");
    expect(paymentBody).toContain("if not v_receipt_verified then");
    expect(paymentBody).toContain("comprobante verificado");
    expect(paymentBody).not.toContain("'source', 'quote_save_cashier_payment'");
  });
});
