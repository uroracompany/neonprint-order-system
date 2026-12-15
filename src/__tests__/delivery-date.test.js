import { describe, expect, it, vi } from "vitest";
import process from "node:process";
import {
  getMinimumDeliveryDate,
  isDeliveryDateBeforeBusinessDate,
  isDeliveryDateInPast,
  isPastDeliveryDateChange,
} from "../utils/deliveryDate";

const NOW = new Date(2026, 7, 25, 10, 0, 0);

describe("delivery date validation", () => {
  it("uses the Santo Domingo business day when the device timezone is UTC", () => {
    const previousTimezone = process.env.TZ;
    process.env.TZ = "UTC";

    try {
      const nearUtcMidnight = new Date("2026-08-26T01:00:00.000Z");

      expect(getMinimumDeliveryDate(nearUtcMidnight)).toBe("2026-08-25");
      expect(isDeliveryDateInPast("2026-08-25", nearUtcMidnight)).toBe(false);
      expect(isDeliveryDateInPast("2026-08-24", nearUtcMidnight)).toBe(true);
    } finally {
      if (previousTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = previousTimezone;
    }
  });

  it("keeps the business day until midnight in Santo Domingo, not one hour earlier", () => {
    // 23:30 in Santo Domingo (UTC-4) is already the next day in UTC-3.
    const lateEvening = new Date("2026-08-26T03:30:00.000Z");
    expect(getMinimumDeliveryDate(lateEvening)).toBe("2026-08-25");
    expect(isDeliveryDateInPast("2026-08-25", lateEvening)).toBe(false);
    expect(getMinimumDeliveryDate(new Date("2026-08-26T04:00:00.000Z"))).toBe("2026-08-26");
  });

  it("uses the current business calendar day as the earliest allowed date", () => {
    expect(getMinimumDeliveryDate(NOW)).toBe("2026-08-25");
    expect(isDeliveryDateInPast("2026-08-24", NOW)).toBe(true);
    expect(isDeliveryDateInPast("2026-08-25", NOW)).toBe(false);
  });

  it("allows an existing overdue order to keep its date but rejects a new past value", () => {
    expect(isPastDeliveryDateChange("2026-08-20", "2026-08-20", NOW)).toBe(false);
    expect(isPastDeliveryDateChange("2026-08-24", "2026-08-20", NOW)).toBe(true);
  });

  it("compares Designer dates against the explicit server business date", () => {
    expect(isDeliveryDateBeforeBusinessDate("2026-12-10", "2026-12-10")).toBe(false);
    expect(isDeliveryDateBeforeBusinessDate("2026-12-09", "2026-12-10")).toBe(true);
  });

  it("does not use the computer clock when comparing a server business date", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-02T12:00:00.000Z"));

    expect(isDeliveryDateBeforeBusinessDate("2026-12-10", "2026-12-10")).toBe(false);
    expect(isDeliveryDateBeforeBusinessDate("2026-12-10", "2026-12-11")).toBe(true);

    vi.useRealTimers();
  });

  it("treats malformed date keys as non-past without reading the local clock", () => {
    expect(isDeliveryDateBeforeBusinessDate("10/12/2026", "2026-12-10")).toBe(false);
    expect(isDeliveryDateBeforeBusinessDate("2026-12-10", "10/12/2026")).toBe(false);
    expect(isDeliveryDateBeforeBusinessDate("", "2026-12-10")).toBe(false);
  });
});
