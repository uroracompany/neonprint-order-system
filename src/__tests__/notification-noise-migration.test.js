import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isToastOnlyNotification, filterActiveNotifications, filterVisibleToasts } from "../utils/notifications";

const migration = readFileSync(
  "supabase/migrations/20261216160000_notification_noise_own_actions.sql",
  "utf8",
).replace(/\r\n/g, "\n");

const notifyMany = migration.slice(
  migration.indexOf("create or replace function public.notify_many("),
  migration.indexOf("$function$;") + "$function$;".length,
);

describe("F1-03 notification noise migration", () => {
  it("keeps notify_many's signature, security definer and search_path", () => {
    expect(notifyMany).toContain("p_metadata jsonb default '{}'::jsonb");
    expect(notifyMany).toContain("returns void");
    expect(notifyMany).toContain("security definer");
    expect(notifyMany).toContain("set search_path to 'public'");
    expect(migration).not.toMatch(/\b(grant|revoke|drop)\b/i);
  });

  it("detects the actor the same way browser push does", () => {
    expect(notifyMany).toContain("coalesce(recipient = caller_id, false)");
    for (const key of ["actor_id", "authorized_by", "assigned_by"]) {
      expect(notifyMany).toContain(`coalesce(p_metadata->>'${key}', '')`);
    }
  });

  it("stores the actor's own notice as a read, soft-deleted toast-only row", () => {
    const ownBranch = notifyMany.slice(notifyMany.indexOf("if is_own_action then"), notifyMany.indexOf("continue;"));
    expect(ownBranch).toContain("insert into public.notifications (user_id, type, title, message, order_id, metadata, is_read, deleted_at)");
    expect(ownBranch).toContain("jsonb_build_object('delivery', 'toast', 'actor_id', recipient)");
    expect(ownBranch).toMatch(/true,\s+now\(\)/);
    expect(ownBranch).toContain("interval '10 seconds'");
  });

  it("keeps the existing dedupe path for everyone else", () => {
    const othersBranch = notifyMany.slice(notifyMany.indexOf("continue;"));
    expect(othersBranch).toContain("(deleted_at is not null or coalesce(is_archived, false) = true)");
    expect(othersBranch).toContain("interval '10 minutes'");
    expect(othersBranch).toContain("values (recipient, p_type, p_title, p_message, p_order_id, coalesce(p_metadata, '{}'::jsonb))");
  });

  it("patches the status notice from the live definition with exact-once guards", () => {
    expect(migration).toContain("pg_get_functiondef('public.handle_order_change_notification()'::regprocedure)");
    expect(migration).toContain("new.status not in (''cancelled'', ''in_Production'', ''in_Termination'')");
    expect(migration).toContain("case when new.status = ''in_Delivered'' then array[]::uuid[] else production_users end");
    expect(migration.match(/raise exception/g)).toHaveLength(2);
  });
});

describe("toast-only notifications", () => {
  const ownAction = {
    id: "n1",
    is_read: true,
    is_archived: false,
    deleted_at: "2026-12-15T12:00:00Z",
    metadata: { delivery: "toast", event_kind: "quote_assignment_confirmation" },
  };

  it("are recognised by their delivery marker", () => {
    expect(isToastOnlyNotification(ownAction)).toBe(true);
    expect(isToastOnlyNotification({ metadata: { event_kind: "quote_assigned" } })).toBe(false);
    expect(isToastOnlyNotification(null)).toBe(false);
  });

  it("never count as active bell notifications", () => {
    expect(filterActiveNotifications([ownAction])).toHaveLength(0);
  });

  it("stay visible as toasts, while archived or deleted notices do not", () => {
    const active = { id: "n2", is_archived: false, deleted_at: null, metadata: {} };
    const deleted = { id: "n3", is_archived: false, deleted_at: "2026-12-15T12:00:00Z", metadata: {} };
    expect(filterVisibleToasts([ownAction, active, deleted]).map((toast) => toast.id)).toEqual(["n1", "n2"]);
  });

  it("are not filtered out of the admin toast stack", () => {
    const dashboard = readFileSync("src/pages/dashboard.jsx", "utf8");
    expect(dashboard).toContain("const adminVisibleToasts = useMemo(() => filterVisibleToasts(notif.toasts), [notif.toasts]);");
  });
});
