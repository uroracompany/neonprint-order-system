import { readFileSync } from "node:fs";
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

describe("Production assignment preselection (F1-07 / F1-08)", () => {
  it("uses the owner chosen while configuring the files, else the only producer of the area", () => {
    expect(getPreselectedAssignments(areas, users, { digital: "dig-2" })).toEqual({
      dtf: "dtf-1",
      digital: "dig-2",
    });
  });

  it("ignores a known owner that is no longer an active producer of that area", () => {
    expect(getPreselectedAssignments(areas, users, { ploteo: "dig-1", dtf: "gone" })).toEqual({ dtf: "dtf-1" });
  });

  it("leaves areas with several producers and no known owner for the person to choose", () => {
    expect(getPreselectedAssignments(areas, users, {})).toEqual({ dtf: "dtf-1" });
  });

  it("the designer's file step preselects the only producer of a newly chosen area", () => {
    const source = readFileSync("src/components/designer/DesignerOrderFiles.jsx", "utf8");
    expect(source).toContain("const areaProducers = producers.filter((user) => user.role === area?.role);");
    expect(source).toContain(": areaProducers.length === 1 ? areaProducers[0].id : \"\";");
  });
});
