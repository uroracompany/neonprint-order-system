import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

const readProjectFile = (relativePath) => fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("global overdue order filters contract", () => {
  it("keeps overdue as a predicate and removes the shared priority sorter", () => {
    const deadlineHelper = readProjectFile("src/utils/orderDeadline.js");

    expect(deadlineHelper).toContain("export const isOrderOverdue");
    expect(deadlineHelper).not.toContain("sortOrdersByDeadlinePriority");
  });
});
