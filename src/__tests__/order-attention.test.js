import { describe, expect, it } from "vitest";
import { getDaysStalled } from "../utils/orderAttention";

const NOW = new Date("2026-12-23T03:30:00.000Z");
const days = (status, status_changed_at) => getDaysStalled({ status, status_changed_at }, NOW);

describe("an order that does not move", () => {
  it("needs more than 7 days in the same stage", () => {
    expect(days("in_Design", "2026-12-16T03:30:00.000Z")).toBe(0);
    expect(days("in_Design", "2026-12-16T03:29:59.000Z")).toBe(7);
  });

  it("never counts what is over, nor an order without the date of its last change", () => {
    expect(days("in_Delivered", "2026-12-01T12:00:00Z")).toBe(0);
    expect(days("cancelled", "2026-12-01T12:00:00Z")).toBe(0);
    expect(days("in_Design", null)).toBe(0);
  });
});
