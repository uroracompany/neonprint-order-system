import { describe, expect, it } from "vitest";
import {
  getProductionCardAssignees,
  getProductionDeliveryInfo,
  getProductionOrderCode,
} from "../utils/production";

// Midday on 2026-12-15 in the deadline time zone.
const NOW = new Date("2026-12-15T15:00:00Z");

describe("Production card identity", () => {
  it("uses the same short order code as Caja and Entrega", () => {
    expect(getProductionOrderCode({ id: "a4236f4b-6e8c-4b8f-be32-672ab0ec185a" })).toBe("#A4236F4B");
    expect(getProductionOrderCode({})).toBe("#---");
  });

  it("shows a future delivery date without warnings", () => {
    const info = getProductionDeliveryInfo({ delivery_date: "2026-12-18", status: "in_Production" }, NOW);
    expect(info.tone).toBe("ok");
    expect(info.label).toMatch(/^18 dic/);
    expect(info.note).toBe("");
  });

  it("flags overdue orders with the number of days", () => {
    expect(getProductionDeliveryInfo({ delivery_date: "2026-12-14", status: "in_Production" }, NOW))
      .toMatchObject({ tone: "overdue", note: "Atrasada · 1 día" });
    expect(getProductionDeliveryInfo({ delivery_date: "2026-12-10", status: "in_Termination" }, NOW))
      .toMatchObject({ tone: "overdue", note: "Atrasada · 5 días" });
  });

  it("flags orders due today, except closed ones", () => {
    expect(getProductionDeliveryInfo({ delivery_date: "2026-12-15", status: "in_Production" }, NOW))
      .toMatchObject({ tone: "today", note: "Entrega hoy" });
    expect(getProductionDeliveryInfo({ delivery_date: "2026-12-15", status: "in_Delivered" }, NOW))
      .toMatchObject({ tone: "ok", note: "" });
    expect(getProductionDeliveryInfo({ delivery_date: "2026-12-10", status: "in_Delivered" }, NOW).tone).toBe("ok");
  });

  it("adds the year only when it differs and handles a missing date", () => {
    expect(getProductionDeliveryInfo({ delivery_date: "2027-01-05", status: "in_Production" }, NOW).label).toMatch(/2027/);
    expect(getProductionDeliveryInfo({ delivery_date: null, status: "in_Production" }, NOW))
      .toEqual({ label: "Sin fecha de entrega", tone: "none", note: "" });
  });
});

const ORDER_ID = "order-1";
const ME = "user-me";
const OTHER = "user-other";
const FORMER = "user-former";

const file = (overrides = {}) => ({
  id: `file-${Math.random()}`,
  order_id: ORDER_ID,
  url: "supabase://order-docs/orders/order-1/design-banner.png",
  production_area_code: "dtf",
  design_asset_role: "production",
  status: "in_production",
  assigned_to: null,
  ...overrides,
});

const assignment = (areaCode, assignedTo) => ({
  id: `assignment-${areaCode}`,
  order_id: ORDER_ID,
  production_area_code: areaCode,
  assigned_to: assignedTo,
});

describe("getProductionCardAssignees", () => {
  it("reports the viewer's own file as theirs, ignoring the legacy production_id", () => {
    const order = {
      id: ORDER_ID,
      production_id: null,
      order_production_files: [file({ assigned_to: ME })],
      order_production_assignments: [assignment("dtf", ME)],
    };

    expect(getProductionCardAssignees(order, ME)).toEqual([
      { areaCode: "dtf", areaLabel: "DTF", userId: ME, isCurrentUser: true },
    ]);
  });

  it("uses the transferred file owner instead of the original area assignment", () => {
    const order = {
      id: ORDER_ID,
      order_production_files: [file({ assigned_to: OTHER })],
      order_production_assignments: [assignment("dtf", FORMER)],
    };

    expect(getProductionCardAssignees(order, ME)).toEqual([
      { areaCode: "dtf", areaLabel: "DTF", userId: OTHER, isCurrentUser: false },
    ]);
  });

  it("lists every visible area once, with the viewer first", () => {
    const order = {
      id: ORDER_ID,
      order_production_files: [
        file({ production_area_code: "digital", assigned_to: OTHER }),
        file({ production_area_code: "dtf", assigned_to: ME }),
        file({ production_area_code: "dtf", assigned_to: ME }),
      ],
      order_production_assignments: [],
    };

    expect(getProductionCardAssignees(order, ME).map(({ areaCode, userId }) => `${areaCode}:${userId}`)).toEqual([
      `dtf:${ME}`,
      `digital:${OTHER}`,
    ]);
  });

  it("falls back to the area assignment when the file has no owner yet", () => {
    const order = {
      id: ORDER_ID,
      order_production_files: [file({ production_area_code: "ploteo", assigned_to: null })],
      order_production_assignments: [assignment("ploteo", OTHER)],
    };

    expect(getProductionCardAssignees(order, ME)).toEqual([
      { areaCode: "ploteo", areaLabel: "Ploteo", userId: OTHER, isCurrentUser: false },
    ]);
  });

  it("uses assignments when no production file is visible", () => {
    const order = {
      id: ORDER_ID,
      order_production_files: [],
      order_production_assignments: [assignment("dtf", ME)],
    };

    expect(getProductionCardAssignees(order, ME)).toEqual([
      { areaCode: "dtf", areaLabel: "DTF", userId: ME, isCurrentUser: true },
    ]);
  });

  it("ignores reference files and returns nothing when no owner is visible", () => {
    const order = {
      id: ORDER_ID,
      order_production_files: [
        file({ design_asset_role: "reference", assigned_to: OTHER }),
        file({ assigned_to: null }),
      ],
      order_production_assignments: [],
    };

    expect(getProductionCardAssignees(order, ME)).toEqual([]);
    expect(getProductionCardAssignees({ id: ORDER_ID }, ME)).toEqual([]);
  });
});
