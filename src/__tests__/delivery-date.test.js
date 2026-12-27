import { describe, expect, it  } from "vitest";
import process from "node:process";
import {
  getMinimumDeliveryDate,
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
});
