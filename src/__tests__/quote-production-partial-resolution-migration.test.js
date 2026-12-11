/* global process */
import { readFileSync } from "node:fs";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationDirectory = resolve(process.cwd(), "supabase/migrations");
const migrationName = readdirSync(migrationDirectory).find((name) => name.endsWith("_quote_resolve_production_partial_payment.sql"));
const migration = readFileSync(join(migrationDirectory, migrationName), "utf8");

describe("RPC de resolución de pago parcial después de Producción", () => {
  it("limita el RPC a Caja autenticada y usa versión, bloqueo y autorización de la orden", () => {
    expect(migration).toContain("public.quote_resolve_production_partial_payment(");
    expect(migration).toContain("security definer\nset search_path = ''");
    expect(migration).toContain("revoke all on function public.quote_resolve_production_partial_payment(uuid, text, text, timestamptz) from public, anon");
    expect(migration).toContain("to authenticated");
    expect(migration).toContain("p.role = 'quote'");
    expect(migration).toContain("p.deleted_at is null");
    expect(migration).toContain("for update");
    expect(migration).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(migration).toContain("v_order.quote_id is distinct from v_actor");
    expect(migration).toContain("v_order.production_authorized_at is null");
    expect(migration).toContain("public.order_has_confirmable_payment");
    expect(migration).toContain("public.quote_has_uploaded_payment_receipt");
    expect(migration).toContain("pg_catalog.set_config('app.neonprint_production_partial_resolution', v_order.id::text, true)");
  });

  it("hace que cada trigger acepte solo el mismo capability y shape de orden elegible", () => {
    const guards = [
      "public.guard_order_financial_write_ownership()",
      "public.enforce_partial_payment_order_guards()",
      "public.enforce_order_payment_lifecycle()",
    ];
    guards.forEach((guard) => {
      const start = migration.indexOf(`create or replace function ${guard}`);
      expect(start).toBeGreaterThanOrEqual(0);
      const body = migration.slice(start, migration.indexOf("$$;", start) + 3);
      expect(body).toContain("app.neonprint_production_partial_resolution");
      expect(body).toMatch(/old\.quote_id = v_actor|auth\.uid\(\) = old\.quote_id/);
      expect(body).toContain("old.payment_status = 'parcial'");
      expect(body).toContain("old.invoice_number is not distinct from new.invoice_number");
      expect(body).toContain("old.invoice_assignment_mode is not distinct from new.invoice_assignment_mode");
      expect(body).toContain("old.production_authorized_at is not null");
      expect(body).toContain("old.operational_status is not distinct from new.operational_status");
      expect(body).toContain("not coalesce(old.is_archived_quote, false)");
    });
    expect(migration).toContain("'payment_confirmed'");
    expect(migration).toContain("'credit_granted'");
    expect(migration).toContain("accounts_receivable");
  });
});
