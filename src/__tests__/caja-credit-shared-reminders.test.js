/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261218121905_caja_credit_shared_reminders.sql"), "utf8");

const bodyOf = (name) => {
  const start = sql.indexOf(`create or replace function ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf("\n$$;", start);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end);
};

describe("contrato SQL de recordatorios compartidos de Caja", () => {
  it("separa acceso global de Caja de scopes históricos y protege identidad", () => {
    const access = bodyOf("public.can_access_credit_custom_reminder");
    expect(access).toContain("v_uid uuid := auth.uid()");
    expect(access).toContain("p_user_id <> v_uid");
    expect(access).toContain("p.deleted_at is null");
    expect(access).toContain("if v_visibility_scope = 'cashier_shared' then return v_role = 'quote'");
    expect(access).toContain("if v_visibility_scope = 'creator' then return v_uid = v_created_by");
    expect(sql).toContain("revoke all on public.credit_custom_reminders, public.credit_custom_reminder_orders from public, anon, authenticated");
    expect(sql).toContain("grant select on public.credit_custom_reminders, public.credit_custom_reminder_orders to authenticated");
  });

  it("serializa creación y edición por cliente sin reemplazar implícitamente el recordatorio", () => {
    const create = bodyOf("public.create_credit_client_reminder");
    const edit = bodyOf("public.update_credit_client_reminder");
    expect(sql).toContain("create unique index credit_reminders_one_active_cashier_client");
    for (const body of [create, edit]) {
      expect(body).toContain("p.role = 'quote'");
      expect(body).toContain("pg_advisory_xact_lock(hashtextextended('neonprint-credit:'");
      expect(body).toContain("private.credit_client_has_open_receivable");
      expect(body).toContain("p_remind_at <= clock_timestamp()");
    }
    expect(create).toContain("Ya existe un recordatorio activo");
    expect(create).not.toContain("set status = 'cancelled'");
    expect(edit).toContain("r.updated_at = p_expected_updated_at");
    expect(edit).toContain("notification_cycle = r.notification_cycle + 1");
  });

  it("reconcilia el último crédito pendiente y conserva la auditoría", () => {
    const cancel = bodyOf("private.cancel_credit_reminder_when_client_clear");
    expect(cancel).toContain("if not private.credit_client_has_open_receivable(old.client_id)");
    expect(cancel).toContain("cancelled_by = auth.uid()");
    expect(sql).toContain("after update of status, client_id on public.accounts_receivable");
    expect(sql).toContain("private.credit_reminder_history");
    expect(sql).toContain("to_jsonb(old)");
    expect(bodyOf("public.acknowledge_credit_custom_reminder")).toContain("if v_status = 'acknowledged' then return true");
    expect(bodyOf("public.acknowledge_credit_custom_reminder")).toContain("if v_scope = 'cashier_shared' then");
    expect(bodyOf("public.touch_credit_custom_reminders")).toContain("r.visibility_scope <> 'cashier_shared'");
  });

  it("comprueba la versión del recordatorio compartido antes de atenderlo bajo el lock", () => {
    const acknowledge = bodyOf("public.acknowledge_credit_custom_reminder_checked");
    expect(acknowledge).toContain("p.role = 'quote'");
    expect(acknowledge).toContain("p.deleted_at is null");
    expect(acknowledge).toContain("p_expected_updated_at is null");
    expect(acknowledge).toContain("r.updated_at = p_expected_updated_at");
    expect(acknowledge.indexOf("pg_advisory_xact_lock")).toBeLessThan(acknowledge.indexOf("update public.credit_custom_reminders"));
    expect(sql).toContain("grant execute on function public.acknowledge_credit_custom_reminder_checked(uuid,timestamptz) to authenticated");
  });

  it("despacha de manera privada e idempotente por ciclo y destinatario", () => {
    const dispatch = bodyOf("private.dispatch_due_credit_reminders");
    expect(sql).toContain("primary key (reminder_id, notification_cycle, recipient_id)");
    expect(dispatch).toContain("pg_try_advisory_xact_lock");
    expect(dispatch).toContain("on conflict do nothing returning recipient_id");
    expect(dispatch).toContain("if v_inserted is not null then");
    expect(dispatch).toContain("'event_id',v_reminder.id::text || ':' || v_reminder.notification_cycle::text");
    expect(sql).toContain("revoke all on function private.dispatch_due_credit_reminders() from public, anon, authenticated, service_role");
    expect(bodyOf("public.dispatch_due_credit_reminder_notifications")).toContain("p.role in ('quote', 'admin')");
    expect(sql).toContain("'select private.dispatch_due_credit_reminders();'");
  });
});
