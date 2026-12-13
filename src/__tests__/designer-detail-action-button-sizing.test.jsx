import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

const testDirectory = dirname(fileURLToPath(import.meta.url));
const styles = readFileSync(resolve(testDirectory, "../css-components/page-designer.css"), "utf8");

const scopedRule = (selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`, "s"))?.[1] ?? "";
};

describe("Designer order detail action button sizing", () => {
  it("matches the tracking link dimensions and keeps the mobile stacked layout", () => {
    const actions = styles.match(/\.ps-modal\.designer-order-detail-drawer \.designer-order-modal__footer > \.designer-order-modal__button--quotation,\s*\.ps-modal\.designer-order-detail-drawer \.designer-order-modal__footer > \.designer-order-modal__button--primary\s*\{([^}]*)\}/s)?.[1] ?? "";

    expect(actions).toMatch(/min-height:\s*38px/);
    expect(actions).toMatch(/padding:\s*0\s+11px/);
    expect(actions).toMatch(/gap:\s*8px/);
    expect(actions).toMatch(/width:\s*164px/);
    expect(actions).toMatch(/white-space:\s*nowrap/);
    expect(actions).toMatch(/align-items:\s*center/);
    expect(actions).toMatch(/justify-content:\s*center/);
    expect(styles).toMatch(/@media\s*\(max-width:\s*760px\)[\s\S]*?\.ps-modal\.designer-order-detail-drawer \.designer-order-modal__footer > button\s*\{[^}]*width:\s*100%;/s);
  });

  it("uses solid accent blue for Caja while leaving Save colors unchanged", () => {
    const quotation = scopedRule(".ps-modal.designer-order-detail-drawer .designer-order-modal__footer > .designer-order-modal__button--quotation");

    expect(quotation).toMatch(/background:\s*#1d4ed8/);
    expect(quotation).toMatch(/color:\s*#fff(?:fff)?/i);
    expect(styles).toMatch(/\.designer-order-modal__button--primary\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*var\(--pd-primary\)[^}]*color:\s*#ffffff/s);
    expect(styles).not.toMatch(/\.ps-modal\.designer-order-detail-drawer \.designer-order-modal__footer > \.designer-order-modal__button--primary\s*\{[^}]*\b(?:background|color)\s*:/s);
  });
});
