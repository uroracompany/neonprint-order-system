import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (name) => readFileSync(resolve("supabase/migrations", name), "utf8").replace(/\r\n/g, "\n");
const policy = read("20261216100000_browser_push_policy.sql");
const milestones = read("20261216100100_order_milestone_notifications.sql");
const payment = read("20261216110000_payment_notice_only_to_cashier.sql");
const allowList = policy.slice(policy.indexOf("else p_event_kind in ("), policy.indexOf("  end;"));

describe("browser push policy migration", () => {
  it("is an allow-list: unknown kinds are not pushed and admins only get urgent kinds", () => {
    expect(policy).toContain("when coalesce(p_event_kind, '') = '' then false");
    expect(policy).toMatch(/in \('admin', 'semi_admin'\) then p_event_kind in \(\s*'order_cancelled', 'order_delivery_overdue', 'admin_intervention_notice', 'credit_client_reminder_due'/);
  });

  it("never pushes payments, status copies, own confirmations or delivered notices", () => {
    expect(policy).toContain("when p_event_kind = 'status_changed' then false");
    for (const kind of ["payment_updated", "payment_confirmed", "order_delivered", "order_in_production", "order_sent_to_delivery_info", "designer_assigned_confirmation", "order_created", "order_archived", "production_routed", "semi_admin_confirmation"]) {
      expect(allowList).not.toContain(`'${kind}'`);
    }
  });

  it("pushes the cross-user events: to Caja, authorization, production and the hand-off to Delivery", () => {
    for (const kind of ["designer_assigned", "quote_assigned", "production_authorized", "production_assigned", "production_file_transfer_assigned", "order_sent_to_delivery", "delivery_rework_returned_to_delivery", "partial_payment_completed"]) {
      expect(allowList).toContain(`'${kind}'`);
    }
  });

  it("never pushes to the person who performed the action, whatever key the RPC uses", () => {
    for (const key of ["actor_id", "authorized_by", "assigned_by"]) {
      expect(policy).toContain(`new.metadata->>'${key}'`);
    }
  });

  it("keeps push functions out of client reach", () => {
    expect(policy).toContain("revoke all on function public.enqueue_browser_push_for_notification() from public, anon, authenticated;");
    expect(milestones).toContain("revoke all on function public.handle_order_milestone_notification() from public, anon, authenticated;");
  });
});

describe("order milestone notifications", () => {
  it("notifies Delivery with the pushed kind and Caja with an in-app only kind, never the actor", () => {
    expect(milestones).toContain("'order_sent_to_delivery')");
    expect(milestones).toContain("'order_sent_to_delivery_info')");
    expect(milestones).toContain("is not distinct from 'delivery_rework' then return new;");
    expect((milestones.match(/array_remove\(/g) || []).length).toBeGreaterThanOrEqual(4);
    expect(milestones).toContain("after update of status on public.orders");
  });

  it("does not notify anyone about payments", () => {
    expect(milestones).not.toContain("payment_updated");
    expect(milestones).not.toContain("payment_status, invoice_payment");
  });
});

describe("payment notice migration", () => {
  it("limits the in-app payment notice to Caja and the actor and fails loudly if the source changed", () => {
    expect(payment).toContain("array_remove(public.order_cashier_quote_recipients(new) || array[actor_id], null),");
    expect(payment).not.toMatch(/v_new constant text :=.*(seller_id|created_by|admins)/);
    expect(payment).toContain("raise exception 'payment recipients line not found exactly once");
  });
});
