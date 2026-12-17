import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const topbar = readFileSync(resolve("src/components/workbench/WorkbenchTopbar.jsx"), "utf8");

it("renders the page title with the authenticated user's existing display-name fallback", () => {
  // Stage 1A: the shared top bar renders the title the page builds.
  expect(page).toContain("title={`${pageTitle} — ${displayName}`}");
  expect(topbar).toContain('<div className="pd-page-title">{title}</div>');
  expect(page).toContain("user?.user_metadata?.display_name ||");
  expect(page).toContain("user?.displayName ||");
  expect(page).toContain('user?.email?.split("@")[0] ||');
  expect(page).toContain('"Disenador";');
});
