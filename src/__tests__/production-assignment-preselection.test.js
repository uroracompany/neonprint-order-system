import { describe, expect, it } from "vitest";
import { getPreselectedAssignments } from "../utils/productionAssignmentPreselection";

const areas = [
  { code: "dtf", role: "dtf_producer" },
  { code: "digital", role: "digital_producer" },
  { code: "ploteo", role: "plotter_producer" },
];
const users = [
  { id: "dtf-1", role: "dtf_producer" },
  { id: "dig-1", role: "digital_producer" },
  { id: "dig-2", role: "digital_producer" },
  { id: "plo-1", role: "plotter_producer" },
  { id: "plo-2", role: "plotter_producer" },
];
const team = { areas, producers: users };

describe("Production assignment preselection (F1-07 / F1-08)", () => {
  it("uses the owner chosen while configuring the files, else the only producer of the area", () => {
    expect(getPreselectedAssignments(areas, team, { digital: "dig-2" })).toEqual({
      dtf: "dtf-1",
      digital: "dig-2",
    });
  });

  it("ignores a known owner that is no longer an active producer of that area", () => {
    expect(getPreselectedAssignments(areas, team, { ploteo: "dig-1", dtf: "gone" })).toEqual({ dtf: "dtf-1" });
  });

  it("leaves areas with several producers and no known owner for the person to choose", () => {
    expect(getPreselectedAssignments(areas, team, {})).toEqual({ dtf: "dtf-1" });
  });

  it("offers whoever designed the order only when they are of Semi-Administración", () => {
    const withMaker = { areas: [areas[1]], producers: [users[1], { id: "semi", role: "semi_admin" }] };
    expect(getPreselectedAssignments([areas[1]], withMaker, {})).toEqual({ digital: "dig-1" });
    expect(getPreselectedAssignments([areas[1]], { ...withMaker, designerId: "semi" }, { digital: "semi" })).toEqual({ digital: "semi" });
  });
});
