import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The boards, their windows and their notices share one short list of colours, letter sizes and corners (docs/architecture.md).
const WORKBENCH = "src/components/workbench";
const cssIn = (folder) => readdirSync(folder).filter((file) => file.endsWith(".css")).map((file) => `${folder}/${file}`);
const files = [
  ...cssIn("src/components/seller"),
  "src/components/designer/DesignerOrderFiles.css",
  ...["orderboard", "orderforms", "orderpage"].flatMap((folder) => cssIn(`${WORKBENCH}/${folder}`)),
  ...["BoardForm", "BoardToast", "BoardWindow", "CopyBadge", "EmptyArt", "PersonOption"].map((name) => `${WORKBENCH}/${name}.css`),
];
const tokens = readFileSync(`${WORKBENCH}/tokens.css`, "utf8");

describe("shared base of the order boards", () => {
  it.each(files)("%s takes its colours, letter sizes and corners from tokens.css", (file) => {
    const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|url\("[^"]*"\)/g, "");
    expect(css.match(/#[0-9a-f]{3,8}\b/gi) || []).toEqual([]);
    expect(css.match(/font-size: *[\d.]+[^;]*|font: [^;]*\d+px[^;]*/g) || []).toEqual([]);
    expect(css.match(/border-radius: *[^;}]*[1-9]\d*px[^;}]*/g) || []).toEqual([]);
    const missing = [...css.matchAll(/var\((--ob-(?:size|radius)-[\w-]+|--ob-(?:ink|navy|blue|red|green|amber|text|line|border|white|soft|control|off|focus|on)[\w-]*)\)/g)]
      .map((match) => match[1]).filter((name) => !tokens.includes(`${name}:`));
    expect(missing).toEqual([]);
  });

  it("opens a window over the detail of Caja, a message over the window and a file over everything", () => {
    const layer = (file, selector) => Number(readFileSync(`src/${file}`, "utf8").match(new RegExp(`${selector.replaceAll(".", "\\.")} \\{[^}]*?z-index: (\\d+)`))[1]);
    const layers = [
      layer("css-components/page-quote.css", ".pq-overlay"),
      layer("components/workbench/BoardWindow.css", ".bw--top"),
      layer("components/workbench/BoardToast.css", ".bt"),
      layer("components/designer/DesignerAssetReviewDrawer.css", ".ps-modal-overlay.designer-asset-review-drawer-overlay"),
    ];
    expect(layers).toEqual([...new Set(layers)].sort((a, b) => a - b));
  });

  it("leaves no empty strip on the right of a page that does not scroll", () => {
    const css = readFileSync(`${WORKBENCH}/orderboard/BoardPage.css`, "utf8");
    expect(css).toContain("overflow: hidden auto");
    expect(css).not.toContain("scrollbar-gutter");
  });

  it("lets a click on the drawing of a file box reach the button under it", () => {
    expect(readFileSync(`${WORKBENCH}/EmptyArt.css`, "utf8")).toMatch(/\.ea \{[^}]*pointer-events: none/);
  });

  it("stays a short list", () => {
    const names = [...tokens.slice(tokens.indexOf(":root"), tokens.indexOf("}")).matchAll(/--ob-([\w-]+):/g)].map((match) => match[1]);
    expect(names.filter((name) => name.startsWith("size-")).length).toBeLessThanOrEqual(10);
    expect(names.filter((name) => name.startsWith("radius-")).length).toBeLessThanOrEqual(6);
    expect(names.filter((name) => !/^(size|radius)-/.test(name)).length).toBeLessThanOrEqual(40);
  });
});
