import { describe, expect, it } from "vitest";
import { buildPushPayload, buildPushUrl } from "../../supabase/functions/browser-push/push-payload.ts";

const ORDER = "11111111-2222-4333-8444-555555555555";

describe("browser push payload", () => {
  it("opens the recipient's own page with the order for every role", () => {
    expect(buildPushUrl("designer", ORDER)).toBe(`/designer?orderId=${ORDER}`);
    expect(buildPushUrl("quote", ORDER)).toBe(`/quote?orderId=${ORDER}`);
    expect(buildPushUrl("digital_producer", ORDER)).toBe(`/production?orderId=${ORDER}`);
    expect(buildPushUrl("ploteo_producer", ORDER)).toBe(`/production?orderId=${ORDER}`);
    expect(buildPushUrl("delivery", ORDER)).toBe(`/delivery?orderId=${ORDER}`);
    expect(buildPushUrl("seller", ORDER)).toBe(`/page-seller?orderId=${ORDER}`);
  });

  it("falls back safely for unknown roles, missing or malformed order ids", () => {
    expect(buildPushUrl("admin", ORDER)).toBe("/");
    expect(buildPushUrl(null, ORDER)).toBe("/");
    expect(buildPushUrl("designer", null)).toBe("/designer");
    expect(buildPushUrl("designer", "../../evil?x=1")).toBe("/designer");
  });

  it("uses the notification's own title and message instead of the generic text", () => {
    const payload = buildPushPayload(
      { id: "n1", title: "Orden en producción", message: "La orden de Cliente Demo pasó a Producción.", order_id: ORDER, metadata: { event_kind: "order_in_production" } },
      "designer",
    );
    expect(payload).toEqual({
      title: "Orden en producción",
      body: "La orden de Cliente Demo pasó a Producción.",
      url: `/designer?orderId=${ORDER}`,
      tag: `neonprint:${ORDER}:order_in_production`,
      notificationId: "n1",
    });
  });

  it("never takes the destination from notification metadata", () => {
    const payload = buildPushPayload(
      { id: "n2", title: "x", message: "y", order_id: ORDER, metadata: { event_kind: "a", deep_link: "https://evil.example" } },
      "quote",
    );
    expect(payload.url).toBe(`/quote?orderId=${ORDER}`);
  });

  it("keeps a generic title/body only when the row has none, and truncates long text", () => {
    expect(buildPushPayload({}, null, "Texto del trabajo")).toMatchObject({ title: "NeonPrint RD", body: "Texto del trabajo", url: "/", tag: "neonprint:general:update" });
    expect(buildPushPayload({ title: "t".repeat(200), message: "m".repeat(400) }).title).toHaveLength(80);
    expect(buildPushPayload({ message: "m".repeat(400) }).body).toHaveLength(180);
  });
});
