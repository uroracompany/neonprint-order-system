import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");

function cssRule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  expect(match, `Expected a CSS rule for ${selector}`).not.toBeNull();
  return match[1];
}

describe("Designer header blue theme", () => {
  it("keeps the selected navy header and ties its lower edge to the blue palette", () => {
    const header = cssRule(".pd-topbar");
    expect(header).toMatch(/background:\s*#091127/i);
    expect(header).toMatch(/border-bottom:[^;]*(?:blue|#|rgba)/i);
  });

  it("gives the new order action a contrasting blue treatment", () => {
    const action = cssRule(".pd-topbar .ps-topbar-new-inner");
    expect(action).toMatch(/background:\s*(?:#1d4ed8|var\(--pd-primary-mid\))/i);
    expect(action).toMatch(/color:\s*#fff(?:fff)?\b/i);
  });

  it("scopes notification and logout treatments to the Designer header", () => {
    expect(cssRule(".pd-topbar .nc-bell-btn")).toMatch(/color:\s*(?:#fff(?:fff)?|#bfdbfe|#dbeafe)\b/i);
    expect(cssRule(".pd-topbar .pd-logout-btn")).toMatch(/color:\s*#[0-9a-f]{6}/i);
  });
});
