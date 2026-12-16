import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");

function escapeSelector(selector) {
  return selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cssRules(selector, source = css) {
  const pattern = new RegExp(`${escapeSelector(selector)}\\s*\\{([^}]*)\\}`, "g");
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

function cssRule(selector, source = css) {
  const rules = cssRules(selector, source);
  expect(rules.length, `Expected a CSS rule for ${selector}`).toBeGreaterThan(0);
  return rules[0];
}

function declaration(rule, property) {
  const match = rule.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, "i"));
  expect(match, `Expected a ${property} declaration in: ${rule}`).not.toBeNull();
  return match[1].trim();
}

function mediaBlocks(maxWidth) {
  const blocks = [];
  const opener = new RegExp(`@media\\s*\\(max-width:\\s*${maxWidth}px\\)\\s*\\{`, "g");
  let match;

  while ((match = opener.exec(css)) !== null) {
    const openIndex = match.index + match[0].length - 1;
    let depth = 0;
    let closeIndex = -1;

    for (let index = openIndex; index < css.length; index += 1) {
      if (css[index] === "{") depth += 1;
      else if (css[index] === "}") {
        depth -= 1;
        if (depth === 0) {
          closeIndex = index;
          break;
        }
      }
    }

    expect(closeIndex, `Unclosed @media (max-width: ${maxWidth}px) block`).toBeGreaterThan(openIndex);
    blocks.push(css.slice(openIndex + 1, closeIndex));
    opener.lastIndex = closeIndex + 1;
  }

  return blocks;
}

function paddingsInMedia(maxWidth) {
  return mediaBlocks(maxWidth).flatMap((block) =>
    cssRules(".pd-main-content", block).map((rule) => declaration(rule, "padding"))
  );
}

function metricGridsInMedia(maxWidth) {
  return mediaBlocks(maxWidth).flatMap((block) =>
    cssRules(".pd-metrics", block).map((rule) => declaration(rule, "grid-template-columns"))
  );
}

describe("Designer header-to-metrics spacing contract", () => {
  it("adds 54px above the metrics while keeping desktop side and bottom padding at 26px", () => {
    const padding = declaration(cssRule(".pd-main-content"), "padding");
    expect(padding).toBe("54px 26px 26px 26px");
  });

  it("uses 54px top padding in the max-width 1100px override", () => {
    expect(paddingsInMedia(1100)).toEqual(["54px 20px 20px"]);
  });

  it("uses 54px in the later, effective max-width 768px rule and keeps the earlier 18px rule untouched", () => {
    const paddings = paddingsInMedia(768);

    // Cascade edge case: both 768px declarations exist, and the later one wins.
    expect(paddings).toEqual(["18px", "54px 18px 20px"]);
    expect(paddings.at(-1)).toBe("54px 18px 20px");
  });

  it("keeps the 54px metrics-to-filters gap (28px + 26px) unchanged", () => {
    const metricsGap = Number.parseInt(declaration(cssRule(".pd-metrics"), "margin-bottom"), 10);
    const filtersGap = Number.parseInt(declaration(cssRule(".pd-dashboard-orders"), "margin-top"), 10);

    expect(metricsGap).toBe(28);
    expect(filtersGap).toBe(26);
    expect(metricsGap + filtersGap).toBe(54);
  });

  it("does not regress to the previous 28px header gap or the old mobile top padding", () => {
    expect(declaration(cssRule(".pd-main-content"), "padding")).not.toMatch(/^28px\b/);
    expect(paddingsInMedia(768).at(-1)).not.toBe("22px 18px 20px");
    expect(paddingsInMedia(768).at(-1)).toMatch(/^54px\b/);
  });
});

describe("Nueva Orden button contract (unchanged from baseline)", () => {
  it("keeps the original base fill and white text", () => {
    const base = cssRule(".pd-topbar .ps-topbar-new-inner");
    expect(declaration(base, "background")).toBe("#1d4ed8");
    expect(declaration(base, "color")).toBe("#ffffff");
  });

  it("keeps the original hover fill", () => {
    const hover = cssRule(".pd-topbar .ps-topbar-new-btn:hover .ps-topbar-new-inner");
    expect(declaration(hover, "background")).toBe("#2563eb");
  });

  it("keeps the original 3px light-blue stripe", () => {
    const stripe = cssRule(".pd-topbar .ps-topbar-new-stripe");
    expect(declaration(stripe, "width")).toBe("3px");
    expect(declaration(stripe, "background")).toBe("#93c5fd");
  });

  it("keeps a visible keyboard focus ring", () => {
    const focus = cssRule(".pd-topbar .ps-topbar-new-btn:focus-visible");
    expect(focus).toMatch(/outline:\s*3px solid/);
    expect(focus).not.toMatch(/outline:\s*none/);
  });

  it("does not reintroduce the canceled palette-token treatment", () => {
    for (const selector of [
      ".pd-topbar .ps-topbar-new-inner",
      ".pd-topbar .ps-topbar-new-btn:hover .ps-topbar-new-inner",
      ".pd-topbar .ps-topbar-new-stripe",
    ]) {
      const rule = cssRule(selector);
      expect(rule).not.toMatch(/var\(--(?:pd-)?primary-mid\)/);
      expect(rule).not.toMatch(/var\(--pd-gradient\)/);
      expect(rule).not.toMatch(/var\(--gradient\)/);
    }
  });
});

describe("Designer metric grid keeps its responsive columns", () => {
  it("uses four columns on desktop", () => {
    expect(declaration(cssRule(".pd-metrics"), "grid-template-columns")).toMatch(
      /repeat\(4,\s*minmax\(0,\s*1fr\)\)/
    );
  });

  it("keeps one compact row of four at max-width 1100px and two columns at 700px (F1-16)", () => {
    expect(metricGridsInMedia(1100).at(-1)).toMatch(/repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
    expect(metricGridsInMedia(700).at(-1)).toMatch(/repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  });

  it("uses one column at max-width 560px", () => {
    expect(metricGridsInMedia(560).at(-1)).toBe("1fr");
  });
});
