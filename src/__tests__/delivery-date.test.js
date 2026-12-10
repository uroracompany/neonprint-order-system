import { describe, expect, it } from "vitest";
import process from "node:process";
import {
  getMinimumDeliveryDate,
  isDeliveryDateInPast,
  isPastDeliveryDateChange,
} from "../utils/deliveryDate";

const NOW = new Date(2026, 7, 25, 10, 0, 0);

describe("delivery date validation", () => {
  it("uses the Asuncion calendar day when the device timezone is UTC", () => {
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

  it("uses the current Asuncion calendar day as the earliest allowed date", () => {
    expect(getMinimumDeliveryDate(NOW)).toBe("2026-08-25");
    expect(isDeliveryDateInPast("2026-08-24", NOW)).toBe(true);
    expect(isDeliveryDateInPast("2026-08-25", NOW)).toBe(false);
  });

  it("allows an existing overdue order to keep its date but rejects a new past value", () => {
    expect(isPastDeliveryDateChange("2026-08-20", "2026-08-20", NOW)).toBe(false);
    expect(isPastDeliveryDateChange("2026-08-24", "2026-08-20", NOW)).toBe(true);
  });
});
