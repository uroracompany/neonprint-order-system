import { describe, expect, it } from "vitest";
import { readProjectFile } from "../test-utils/read-project-file.js";

const page = readProjectFile("src/pages/pages-seller.jsx");
const styles = readProjectFile("src/css-components/page-seller.css");

describe("recent orders action layout", () => {
  it("removes the recent-orders panel and its styles from Sales (stages 1B and 1C)", () => {
    expect(page).not.toContain("ps-recent-orders-panel");
    expect(styles).not.toContain(".ps-recent-orders-panel");
  });

  it("keeps the Sales table horizontally scrollable at its compact minimum width", () => {
    expect(styles).toContain(".ps-table-wrap { overflow-x: auto; }");
    expect(styles).toContain(".ps-table {\n  min-width: 760px;");
  });
});
