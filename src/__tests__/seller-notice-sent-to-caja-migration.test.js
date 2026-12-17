import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261216220000_seller_notice_order_sent_to_caja.sql", "utf8").replace(/\r\n/g, "\n");

describe("seller notice when Diseño sends the order to Caja", () => {
  it("notifies the order's seller only on in_Design -> in_Quote and never the actor", () => {
    expect(migration).toMatch(/if old\.status in \('in_Design', 'In_Design'\)\s+and new\.status = 'in_Quote'\s+and new\.seller_id is not null\s+and new\.seller_id is distinct from actor_id then/);
    expect(migration).toMatch(/array\[new\.seller_id\],\s+'order_updated',\s+'Tu orden pasó a Caja'/);
    expect(migration).toContain("jsonb_build_object('event_kind', 'order_sent_to_quote')");
  });

  it("does not repeat the seller in the generic status notice of the same step", () => {
    expect(migration).toMatch(/array_remove\(array\[new\.seller_id, new\.created_by\], case\s+when old\.status in \('in_Design', 'In_Design'\) and new\.status = 'in_Quote' then new\.seller_id\s+end\) \|\| array\[actor_id\]/);
  });

  it("adds the new kind to the push allow-list", () => {
    expect(migration).toContain("'order_sent_to_delivery', 'order_delivered_to_seller', 'order_sent_to_quote',");
  });

  it("recreates the live functions through asserted single replacements", () => {
    expect(migration).toContain("pg_get_functiondef('public.handle_order_change_notification()'::regprocedure)");
    expect(migration).toContain("pg_get_functiondef('public.notification_should_push(text,text,text)'::regprocedure)");
    expect(migration.match(/pg_temp\.np_replace_once\(v_def,/g)).toHaveLength(3);
    expect(migration).toMatch(/if v_count <> 1 then\s+raise exception/);
  });
});
