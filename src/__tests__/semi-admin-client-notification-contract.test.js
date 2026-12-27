import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(resolve(file), "utf8");

describe("Semi-Administración client notification contract", () => {
  it("confirms the client once, with the next step at hand", () => {
    // A person's own actions never stay in their bell (migration 20261216160000), so the page's message is enough.
    const page = read("src/pages/pages-seller.jsx");
    const handler = page.slice(page.indexOf("const handleNewClientCreated"), page.indexOf("const handleCancelOrder"));

    expect(handler).toContain("quedó guardado");
    expect(handler).toContain('label: "Crear su orden"');
    expect(handler).not.toContain("notif.");
  });
});
