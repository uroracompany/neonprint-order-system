import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261216230100_caja_resend_notice_and_return_push.sql", "utf8").replace(/\r\n/g, "\n");

describe("Caja is told when Diseño re-sends an order", () => {
  it("fires only on in_Design -> in_Quote with the same quote_id, to the active Caja user and never the actor", () => {
    expect(migration).toMatch(/if old\.status in \('in_Design', 'In_Design'\)\s+and new\.status = 'in_Quote'\s+and new\.quote_id is not null\s+and new\.quote_id is not distinct from old\.quote_id/);
    expect(migration).toContain("array_remove(quote_recipients, actor_id)");
    expect(migration).toMatch(/'order_assigned',\s+'Orden reenviada a Caja'/);
    expect(migration).toContain("jsonb_build_object('event_kind', 'quote_assigned', 'resent', true)");
  });

  it("pushes the seller notice of Devolver a Ventas", () => {
    expect(migration).toContain("'order_delivered_to_seller', 'order_sent_to_quote', 'designer_returned_to_sales',");
  });

  it("patches the live functions through asserted single replacements", () => {
    expect(migration.match(/pg_temp\.np_replace_once\(v_def,/g)).toHaveLength(2);
    expect(migration).toMatch(/if v_count <> 1 then\s+raise exception/);
  });
});
