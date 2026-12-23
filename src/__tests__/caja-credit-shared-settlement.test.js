import process from "node:process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261218121900_caja_credit_shared_settlement.sql"),
  "utf8",
);

const functionBody = (name) => migration
  .split(`create or replace function ${name}(`)[1]
  .split("$$;")[0];

describe("shared Caja credit settlement migration", () => {
  const settlement = functionBody("private.settle_credit_orders_internal");
  const proof = functionBody("private.is_shared_credit_settlement");
  const grant = functionBody("public.sync_credit_receivable_from_order");

  it("separates financial eligibility from order assignment and archive flags", () => {
    expect(settlement).toContain("p.role = 'quote'");
    expect(settlement).toContain("p.deleted_at is null");
    expect(settlement).toContain("o.payment_status = 'credito'");
    expect(settlement).toContain("o.status <> 'cancelled'");
    expect(settlement).toContain("o.operational_status is distinct from 'blocked'");
    // Only the old, assigned-cashier RPC keeps these restrictions.
    expect(settlement).toContain("if p_legacy and exists (");
    expect(settlement).toContain("o.quote_id is distinct from v_actor");
    expect(settlement).toContain("coalesce(o.is_archived, false)");
    expect(functionBody("public.settle_credit_orders")).toContain("p_order_ids, null, p_notes, p_receipt_url, true");
    expect(functionBody("public.settle_credit_orders_checked")).toContain("p_order_ids, p_expected_versions, p_notes, p_receipt_url, false");
    expect(settlement).toContain("ar.status = 'open'");
    expect(settlement).toContain("ar.client_id = o.client_id");
    expect(settlement).toContain("nullif(btrim(ar.invoice_number), '') = nullif(btrim(o.invoice_number), '')");
  });

  it("locks validated orders, the client, then receivables, and writes proof before payment", () => {
    const orderLock = settlement.indexOf("from public.orders o where o.id = any(v_ids) order by o.id for update");
    const clientLock = settlement.indexOf("pg_catalog.pg_advisory_xact_lock");
    const receivableLock = settlement.indexOf("from public.accounts_receivable ar where ar.order_id = any(v_ids) order by ar.order_id for update");
    const resolve = settlement.indexOf("update public.accounts_receivable");
    const event = settlement.indexOf("'credit_resolved', 'credito', 'pagado'");
    const update = settlement.indexOf("update public.orders");
    expect(orderLock).toBeGreaterThanOrEqual(0);
    expect(clientLock).toBeGreaterThan(orderLock);
    expect(receivableLock).toBeGreaterThan(clientLock);
    expect(resolve).toBeGreaterThan(receivableLock);
    expect(event).toBeGreaterThan(resolve);
    expect(update).toBeGreaterThan(event);
    expect(settlement).toContain("'payment_transaction_id', pg_catalog.txid_current()");
    expect(settlement).toContain("'invoice_payment', v_invoice_payment");
    expect(settlement).toContain("'cashier_paid_without_receipt'");
  });

  it("requires an exact version map under the locks before resolving any invoice", () => {
    const versionCheck = settlement.indexOf("jsonb_object_keys(p_expected_versions)");
    expect(versionCheck).toBeGreaterThan(settlement.indexOf("from public.accounts_receivable ar where ar.order_id = any(v_ids) order by ar.order_id for update"));
    expect(versionCheck).toBeLessThan(settlement.indexOf("update public.accounts_receivable"));
    expect(settlement).toContain("(p_expected_versions -> o.id::text ->> 'receivable_updated_at')::timestamptz is distinct from ar.updated_at");
    expect(settlement).toContain("(p_expected_versions -> o.id::text ->> 'order_updated_at')::timestamptz is distinct from o.updated_at");
    expect(migration).toContain("revoke all on function private.settle_credit_orders_internal");
    expect(migration).toContain("grant execute on function public.settle_credit_orders_checked(uuid[], jsonb, text, text) to authenticated");
  });

  it("requires private, current evidence and permits only the intended financial fields to change", () => {
    expect(proof).toContain("ar.resolved_by = auth.uid()");
    expect(proof).toContain("e.actor_id = auth.uid()");
    expect(proof).toContain("e.changes->'payment_transaction_id' = pg_catalog.to_jsonb(pg_catalog.txid_current())");
    expect(proof).toContain("e.changes->'payment_version' = pg_catalog.to_jsonb(extract(epoch from p_new.updated_at))");
    expect(proof).toContain("pg_catalog.to_jsonb(p_old) - array['payment_status','invoice_payment','updated_at','updated_by']");
    expect(proof).toContain("pg_catalog.to_jsonb(p_new) - array['payment_status','invoice_payment','updated_at','updated_by']");
    expect(migration).toContain("'public.guard_order_financial_write_ownership()'::regprocedure");
    expect(migration).toContain("'public.enforce_order_payment_lifecycle()'::regprocedure");
    expect(migration).toContain("'public.enforce_production_authorization_lifecycle()'::regprocedure");
    expect(migration).toContain("revoke insert, update, delete, truncate, trigger, references on public.order_events");
    expect(migration).toContain("revoke all on function private.is_shared_credit_settlement");
    expect(migration).toContain("create trigger trg_guard_shared_credit_settlement");
    expect(functionBody("private.guard_shared_credit_settlement")).toContain("not private.is_shared_credit_settlement(old, new)");
  });

  it("reopens only a new credit cycle while preserving historical metadata in an event", () => {
    expect(grant).toContain("old.payment_status = 'credito' then return new");
    expect(grant).toContain("pg_catalog.pg_advisory_xact_lock");
    expect(grant).toContain("'credit_followup_reopened'");
    expect(grant).toContain("'previous_receivable'");
    expect(grant).toContain("status = 'open', issued_at = excluded.issued_at");
    expect(grant).toContain("resolved_at = null, resolved_by = null, resolution_note = null");
    expect(grant).toContain("voided_at = null, voided_by = null, void_reason = null");
    expect(migration).toContain("p_payment_status = ''credito'' and v_order.payment_status = ''credito''");
    expect(migration).toContain("El seguimiento existente requiere reconciliación antes de confirmar otro crédito.");
  });
});
