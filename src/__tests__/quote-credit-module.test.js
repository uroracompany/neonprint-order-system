/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");

describe("modulo de creditos en caja", () => {
  it("agrega el acceso a creditos al header de caja y conserva su carga", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");

    expect(quote).toContain('onClick={() => setActiveTab("credits")}');
    expect(quote).toContain('<Icons.Receipt /> Créditos');
    expect(quote).toContain("fetchAccountsReceivable();");
    expect(quote).toContain("fetchCreditCustomReminders();");
    expect(quote).toContain('tables: ["orders", "accounts_receivable", "clients", "credit_custom_reminders", "order_production_files", "order_events"]');
    expect(quote).toContain('loadQuoteCreditWorkspace(supabase)');
  });

  it("permite a caja operar creditos sin edicion administrativa", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");
    const creditsStart = quote.indexOf('{activeTab === "credits" && (');
    const creditsEnd = quote.indexOf('{activeTab === "orders" && (', creditsStart);
    const creditsBlock = quote.slice(creditsStart, creditsEnd);

    expect(creditsBlock).toContain("Órdenes a crédito");
    expect(creditsBlock).toContain('CreditClientResults');
    expect(creditsBlock).toContain("openCreditReminderModal");
    expect(creditsBlock).toContain("openCreditSettlementModal");
    expect(creditsBlock).not.toContain("handleEditClient");
    expect(creditsBlock).not.toContain("handleDeleteClient");
    expect(creditsBlock).not.toContain("openEditOrder");
  });

  it("usa seguimiento por cliente y Caja cierra créditos", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");
    const migration = readProjectFile("supabase/migrations/20260901120000_simplify_credit_followup.sql");

    expect(quote).toContain('supabase.rpc(reminder ? "update_credit_client_reminder" : "create_credit_client_reminder"');
    expect(quote).toContain('supabase.rpc("credit_pending_alert_is_due"');
    expect(quote).toContain('supabase.rpc("acknowledge_credit_pending_alert"');
    expect(quote).toContain("CreditPendingAlertModal");
    expect(quote).toContain('supabase.rpc("settle_credit_orders_checked"');
    expect(quote).toContain("El cliente ya no tiene órdenes a crédito pendientes.");
    expect(quote).toContain("Describe la razón del recordatorio antes de continuar.");
    expect(quote).toContain("Selecciona una fecha antes de continuar.");
    expect(quote).toContain("if (event.target !== event.currentTarget) return;");
    expect(migration).toContain("Solo Caja puede crear recordatorios de crédito.");
    expect(migration).toContain("interval '30 days'");
  });

  it("muestra recordatorios compartidos y distingue atención de cierre local", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");

    expect(quote).toContain("CreditCustomReminderDueModal");
    expect(quote).toContain("dueCreditCustomReminders");
    expect(quote).toContain("handleAcknowledgeCreditReminder");
    expect(quote).toContain("handleReviewCreditReminder");
    expect(quote).toContain('supabase.rpc("acknowledge_credit_custom_reminder_checked"');
    expect(quote).toContain('item.visibility_scope === "cashier_shared"');
    expect(quote).toContain('query.gt("id", cursor)');
    expect(quote).not.toContain('supabase.rpc("touch_credit_custom_reminders"');
  });
});
