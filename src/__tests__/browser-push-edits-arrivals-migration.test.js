import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261216130000_push_edits_and_arrivals.sql", "utf8").replace(/\r\n/g, "\n");
const allowList = migration.match(/else p_event_kind in \(([\s\S]*?)\)\n  end/)?.[1] || "";

describe("push policy: edits, new files and delivered-to-seller", () => {
  it("pushes the new arrival kinds and still never pushes progress notices", () => {
    for (const kind of ["order_edited", "production_file_added", "order_delivered_to_seller"]) expect(allowList).toContain(`'${kind}'`);
    for (const kind of ["order_in_production", "order_delivered", "order_sent_to_delivery_info", "payment_updated", "status_changed"]) {
      expect(allowList).not.toContain(`'${kind}'`);
    }
  });

  it("edit notices go to the stage owner, never to the actor, and not while the status changes", () => {
    expect(migration).toMatch(/if new\.status is distinct from old\.status then return new; end if;/);
    expect(migration).toMatch(/v_role not in \('designer', 'seller', 'quote'\)/);
    expect(migration).toMatch(/p\.id is distinct from v_actor/);
    expect(migration).toContain("order_production_assignments");
    expect(migration).toMatch(/elsif new\.status = 'in_Completed' then\s+v_recipients := array_remove\(array\[new\.delivery_id\], null\)/);
  });

  it("a new file only notifies when the order is already in production", () => {
    expect(migration).toMatch(/v_order\.status not in \('in_Production', 'in_Termination'\)/);
    expect(migration).toMatch(/new\.assigned_to is not distinct from v_actor/);
  });

  it("the delivered notice to the seller is limited to seller-role requesters and excludes the actor", () => {
    expect(migration).toMatch(/p\.role = 'seller'/);
    expect(migration).toMatch(/array_remove\(v_sellers, v_actor\)/);
  });
});
