import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = ["src/pages/page-quote.jsx", ...readdirSync("src/components/quote").filter((name) => name.endsWith(".jsx")).map((name) => `src/components/quote/${name}`)];

describe("Caja does not create clients", () => {
  it.each(files)("%s has no way to register one", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/CreateClient|createClient|Nuevo\s+Cliente/i);
  });
});
