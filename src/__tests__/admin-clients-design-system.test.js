import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const clientsCss = readFileSync(
  resolve("src/components/clients/AdminClientsModule.css"),
  "utf8",
);

describe("AdminClientsModule design-system contract", () => {
  it("keeps table copy and badges on the shared application scale", () => {
    expect(clientsCss).toMatch(/\.acm-client-cell strong[\s\S]*?font-size:\s*13px;[\s\S]*?font-weight:\s*600;/);
    expect(clientsCss).toMatch(/\.acm-client-cell small,[\s\S]*?font-size:\s*11px;/);
    expect(clientsCss).toMatch(/\.acm-badge[\s\S]*?font-size:\s*11px;[\s\S]*?font-weight:\s*600;/);
  });

  it("preserves detail-card spacing across the global cascade", () => {
    expect(clientsCss).toMatch(/\.pa-panel\.acm-detail-card[\s\S]*?padding:\s*16px 18px;/);
    expect(clientsCss).toMatch(/@media \(max-width: 600px\)[\s\S]*?\.pa-panel\.acm-detail-card[\s\S]*?padding:\s*17px;/);
  });
});
