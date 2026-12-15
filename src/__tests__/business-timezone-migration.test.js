import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUSINESS_TIME_ZONE } from "../utils/businessTimeZone";
import { ORDER_DEADLINE_TIME_ZONE } from "../utils/orderDeadline";
import { MATERIAL_TIMEZONE } from "../utils/kpiHelpers";

const migration = readFileSync("supabase/migrations/20261216150000_business_timezone_santo_domingo.sql", "utf8");

describe("business time zone: Dominican Republic", () => {
  it("uses one business zone in the browser and server helpers", () => {
    expect(BUSINESS_TIME_ZONE).toBe("America/Santo_Domingo");
    expect(ORDER_DEADLINE_TIME_ZONE).toBe(BUSINESS_TIME_ZONE);
    expect(MATERIAL_TIMEZONE).toBe(BUSINESS_TIME_ZONE);
    for (const file of [
      "src/utils/orderDeadline.js",
      "src/utils/deliveryDate.js",
      "src/utils/kpiHelpers.js",
      "server/admin-list-orders-handler.js",
      "server/seller-order-actions-handler.js",
    ]) {
      expect(readFileSync(file, "utf8")).not.toContain("America/Asuncion");
    }
  });

  it("recreates exactly the seven SQL functions with only the zone literal replaced", () => {
    for (const name of [
      "designer_create_order_with_file_specifications",
      "designer_get_business_date",
      "designer_update_full_order",
      "dispatch_daily_admin_credit_summary",
      "dispatch_order_delivery_overdue_notifications",
      "kpi_admin_orders_statistics",
      "kpi_materials_analytics",
    ]) {
      expect(migration).toContain(`'${name}'`);
    }
    expect(migration).toMatch(/pg_catalog\.replace\(\s*pg_catalog\.pg_get_functiondef\(v_function\.oid\),\s*'America\/Asuncion',\s*'America\/Santo_Domingo'\s*\)/);
    expect(migration).toContain("n.nspname = 'public'");
    expect(migration).toContain("p.proname = any (v_expected)");
    expect(migration).toContain("if v_updated <> pg_catalog.array_length(v_expected, 1) then");
    expect(migration).toContain("a function still uses America/Asuncion");
    expect(migration).not.toMatch(/\bdrop\s+function\b/i);
    expect(migration).not.toMatch(/\bgrant\b|\brevoke\b/i);
  });
});
