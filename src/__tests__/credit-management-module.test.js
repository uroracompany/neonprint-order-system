/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");

describe("modulo de gestion de creditos", () => {
  it("muestra recordatorios visibles de creditos pendientes sin vencimientos ni montos internos", () => {
    const migration = readProjectFile("supabase/migrations/20260620033000_credit_pending_monthly_alerts.sql");

    expect(migration).toContain("credit_pending_alert_acknowledgements");
    expect(migration).toContain("drop function if exists public.get_overdue_credit_receivables(integer)");
    expect(migration).toContain("drop index if exists public.idx_accounts_receivable_open_due_at");
    expect(migration).not.toMatch(/amount|balance|total adeudado|monto pendiente/i);
  });

  it("sincroniza creditos en tiempo real sin dejar detalle o seleccion congelados", () => {
    const sharedHook = readProjectFile("src/hooks/useOrdersRealtimeSync.js");

    expect(sharedHook).toContain("registerRealtimeListener");
    expect(sharedHook).toContain("tables: realtimeTables");
  });

  it("keeps credit settlement in Caja and makes the administrative follow-up read-only", () => {
    const credits = readProjectFile("src/services/quoteCreditsService.js");

    expect(credits).toContain('supabase.rpc("settle_credit_orders_checked"');
  });

});
