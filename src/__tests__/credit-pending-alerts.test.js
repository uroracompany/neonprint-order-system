/* global process */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");
const readMigrationByName = (name) => {
  const file = readdirSync(join(process.cwd(), "supabase/migrations"))
    .find((item) => item.endsWith(`${name}.sql`));

  if (!file) throw new Error(`No se encontro la migracion ${name}`);
  return readProjectFile(`supabase/migrations/${file}`);
};

describe("recordatorios visibles de creditos pendientes", () => {
  it("limpia vencimientos y conserva acuse persistente mensual", () => {
    const initialMigration = readProjectFile("supabase/migrations/20260620033000_credit_pending_monthly_alerts.sql");
    const correctiveMigration = readProjectFile("supabase/migrations/20260620050000_credit_custom_reminders.sql");

    expect(initialMigration).toContain("drop function if exists public.get_overdue_credit_receivables(integer)");
    expect(initialMigration).toContain("drop index if exists public.idx_accounts_receivable_open_due_at");
    expect(initialMigration).toContain("create table if not exists public.credit_pending_alert_acknowledgements");
    expect(initialMigration).toContain("unique (user_id, period_key)");
    expect(initialMigration).toContain("enable row level security");
    expect(initialMigration).toContain("grant select, insert on public.credit_pending_alert_acknowledgements to authenticated");
    expect(correctiveMigration).toContain("delete from public.credit_pending_alert_acknowledgements");
    expect(correctiveMigration).toContain("drop constraint if exists credit_pending_alert_ack_period_check");
    expect(correctiveMigration).toContain("check (period_key ~ '^[0-9]{4}-[0-9]{2}$')");
  });

  it("agrega recordatorios personalizados independientes del aviso mensual", () => {
    const migration = readProjectFile("supabase/migrations/20260620050000_credit_custom_reminders.sql");
    const serverTimeMigration = readProjectFile("supabase/migrations/20260620164000_credit_reminder_server_time.sql");

    expect(migration).toContain("create table if not exists public.credit_custom_reminders");
    expect(migration).toContain("create table if not exists public.credit_custom_reminder_orders");
    expect(migration).toContain("status in ('scheduled', 'due', 'acknowledged', 'cancelled')");
    expect(migration).toContain("using ((select auth.uid()) = created_by)");
    expect(serverTimeMigration).toContain("create or replace function public.get_server_time()");
    expect(serverTimeMigration).toContain("select now();");
    expect(serverTimeMigration).toContain("grant execute on function public.get_server_time() to authenticated");
  });

  it("programa los recordatorios personalizados sin depender de recargar la pagina", () => {
    expect(readProjectFile("src/utils/creditReminderTime.js")).toContain("CREDIT_REMINDER_TIME_ZONE = \"America/Santo_Domingo\"");
  });

  it("valida estrictamente recordatorios personalizados antes de crearlos", () => {
    const validationMigration = readMigrationByName("enforce_credit_reminder_validation");

    expect(validationMigration).toContain("alter column note set not null");
    expect(validationMigration).toContain("credit_custom_reminders_note_required");
    expect(validationMigration).toContain("check (btrim(note) <> '')");
    expect(validationMigration).toContain("alter column order_id set not null");
    expect(validationMigration).toContain("create or replace function public.create_credit_custom_reminder");
    expect(validationMigration).toContain("p_order_ids uuid[]");
    expect(validationMigration).toContain("ar.status in ('open', 'partial')");
    expect(validationMigration).toContain("o.payment_status = 'credito'");
    expect(validationMigration).toContain("revoke insert on public.credit_custom_reminders from authenticated");
    expect(validationMigration).toContain("revoke insert on public.credit_custom_reminder_orders from authenticated");
  });
});
