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

  it("keeps catalog and reload icons visible over non-white button surfaces", () => {
    for (const selector of [".pd-topbar .pd-topbar-catalog-btn", ".pd-topbar .pd-topbar-right .ps-icon-btn"]) {
      const button = cssRule(selector);
      expect(button).not.toMatch(/background:\s*#fff(?:fff)?\b/i);
      expect(button).toMatch(/color:\s*(?:#(?:fff|[0-9a-f]{6})|rgba?\()/i);
      expect(button).not.toMatch(/background:\s*#fff(?:fff)?\b[\s\S]*color:\s*#fff(?:fff)?\b/i);
    }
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

  it("provides visible keyboard focus without expanding icon controls on mobile", () => {
    for (const selector of [
      ".pd-topbar .ps-topbar-new-btn:focus-visible",
      ".pd-topbar .pd-topbar-catalog-btn:focus-visible",
      ".pd-topbar .pd-topbar-right .ps-icon-btn:focus-visible",
      ".pd-topbar .nc-bell-btn:focus-visible",
      ".pd-topbar .pd-logout-btn:focus-visible",
    ]) {
      expect(cssRule(selector)).toMatch(/outline:\s*(?:2px|3px)/);
      expect(cssRule(selector)).not.toMatch(/outline:\s*none/);
    }
    expect(css).toMatch(/@media\s*\(max-width:\s*768px\)[\s\S]*?\.pd-topbar-right\s*\{[^}]*flex-wrap:\s*wrap/s);
    expect(css).toMatch(/@media\s*\(max-width:\s*560px\)[\s\S]*?\.pd-topbar-right\s*\{[^}]*gap:/s);
    expect(css).not.toMatch(/\.pd-topbar-catalog-btn\s*\{[^}]*flex:\s*1\s+1\s+auto/s);
  });
});
