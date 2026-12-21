import { describe, expect, it } from "vitest";
import { compareCreditClientUrgency, formatCreditAge, getCreditAgeDays, getCreditAgingTone, getOldestOpenIssuedAt } from "../utils/creditAging";

const DAY = 86400000;
const now = Date.parse("2026-12-21T12:00:00.000Z");

describe("credit aging (plan 20261221-caja-credit-usability)", () => {
  it("counts whole days and tones them neutral, warn and danger", () => {
    expect(getCreditAgeDays(null, now)).toBeNull();
    expect(getCreditAgeDays("not a date", now)).toBeNull();
    expect(getCreditAgeDays(new Date(now - 3 * DAY + 1000).toISOString(), now)).toBe(2);
    expect(getCreditAgeDays(new Date(now + DAY).toISOString(), now)).toBe(0);
    expect([0, 15, 16, 30, 31].map(getCreditAgingTone)).toEqual(["neutral", "neutral", "warn", "warn", "danger"]);
    expect(getCreditAgingTone(null)).toBe("neutral");
    expect([null, 0, 1, 9].map(formatCreditAge)).toEqual(["sin fecha", "hoy", "hace 1 día", "hace 9 días"]);
  });

  it("finds the oldest open invoice only", () => {
    const invoices = [
      { status: "resolved", creditIssuedAt: "2026-10-01T00:00:00Z" },
      { status: "open", creditIssuedAt: "2026-12-10T00:00:00Z" },
      { status: "open", creditIssuedAt: "2026-11-20T00:00:00Z" },
      { status: "open", creditIssuedAt: null },
    ];
    expect(getOldestOpenIssuedAt(invoices)).toBe("2026-11-20T00:00:00Z");
    expect(getOldestOpenIssuedAt([{ status: "void", creditIssuedAt: "2026-01-01T00:00:00Z" }])).toBeNull();
  });

  it("orders clients by due reminder, then oldest debt, then name", () => {
    const groups = [
      { client: { id: "b", name: "Beta" }, oldestOpenIssuedAt: "2026-12-01T00:00:00Z" },
      { client: { id: "c", name: "Carlos" }, oldestOpenIssuedAt: null },
      { client: { id: "a", name: "Alfa" }, oldestOpenIssuedAt: "2026-12-01T00:00:00Z" },
      { client: { id: "d", name: "Delta" }, oldestOpenIssuedAt: "2026-12-15T00:00:00Z" },
      { client: { id: "e", name: "Eco" }, oldestOpenIssuedAt: "2026-11-01T00:00:00Z" },
    ];
    const isDue = (group) => group.client.id === "d";
    expect([...groups].sort((l, r) => compareCreditClientUrgency(l, r, { isDue })).map(group => group.client.id))
      .toEqual(["d", "e", "a", "b", "c"]);
  });
});
