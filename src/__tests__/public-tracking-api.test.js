import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

import handler from "../../api/tracking.js";
import { CLOSED_LINK_DAYS, handlePublicTracking } from "../../server/public-tracking-handler.js";

const ENV = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-key" };
const TOKEN = "11111111-1111-4111-8111-111111111111";
const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
const reply = (order = {}, events = []) => rpc.mockResolvedValue({
  data: { order: { id: "abcdef12-1234-4234-8234-123456789abc", status: "in_Production", ...order }, events },
  error: null,
});
const track = (token = TOKEN) => handlePublicTracking({ token }, ENV);

beforeEach(() => { rpc.mockReset(); });

describe("public tracking answer", () => {
  it("returns only the fields the page shows", async () => {
    reply({
      updated_at: daysAgo(1),
      client_name: "No debe salir",
      production_files: [
        { file_index: 1, display_label: "Banner", production_area_code: "digital", production_area_label: "Digital", status: "pending", updated_at: daysAgo(1), completed_at: null },
        { file_index: 2, display_label: "Parte 2", production_area_code: null, production_area_label: "Sin clasificar", status: "pending" },
      ],
    }, [{ new_status: "Pending", created_at: "2026-12-12T15:00:00Z", actor: "No debe salir" }]);
    const { status, body } = await track();

    expect(status).toBe(200);
    expect(Object.keys(body.order).sort()).toEqual([
      "cancellation_reason", "created_at", "delivery_date", "id", "order_design_type", "order_type", "payment_status", "production_files", "status",
    ]);
    expect(body.order.id).toBe("abcdef12");
    expect(body.order.production_files).toEqual([
      { file_index: 1, display_label: "Banner", production_area_label: "Digital", status: "pending" },
      { file_index: 2, display_label: "Parte 2", production_area_label: null, status: "pending" },
    ]);
    expect(body.events).toEqual([{ new_status: "Pending", created_at: "2026-12-12T15:00:00Z" }]);
  });

  it.each(["in_Delivered", "cancelled"])("closes the link some time after the order is %s", async (status) => {
    reply({ status }, [{ new_status: status, created_at: daysAgo(CLOSED_LINK_DAYS - 1) }]);
    expect((await track()).status).toBe(200);
    reply({ status }, [{ new_status: status, created_at: daysAgo(CLOSED_LINK_DAYS + 1) }]);
    const expired = await track();
    reply();
    expect(expired).toEqual(await track("not-a-token"));
  });

  it("never closes the link of an order still in progress", async () => {
    reply({ updated_at: daysAgo(400) }, [{ new_status: "in_Production", created_at: daysAgo(400) }]);
    expect((await track()).status).toBe(200);
  });
});

describe("public tracking endpoint", () => {
  it("keeps its limit when the caller changes the URL or the body", async () => {
    const statuses = [];
    for (let i = 0; i < 14; i += 1) {
      const res = { setHeader: vi.fn(), json: vi.fn(), status: vi.fn((code) => { statuses.push(code); return res; }) };
      await handler({ method: "POST", url: `/api/tracking?x=${i}`, headers: { "x-vercel-forwarded-for": "9.9.9.9" }, body: { action: `a${i}` } }, res);
    }
    expect(statuses.slice(0, 12)).toEqual(Array(12).fill(404));
    expect(statuses.slice(12)).toEqual([429, 429]);
  });

  it("keeps tracking pages out of search engines and other sites' frames", () => {
    const { headers } = JSON.parse(readFileSync("vercel.json", "utf8"));
    const rule = headers.find(({ source }) => source === "/track/(.*)");
    const values = Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]));
    expect(values["X-Robots-Tag"]).toContain("noindex");
    expect(values["Referrer-Policy"]).toBe("no-referrer");
    expect(values["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });
});
