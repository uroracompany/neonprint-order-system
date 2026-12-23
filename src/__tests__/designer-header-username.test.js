import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const topbar = readFileSync(resolve("src/components/workbench/WorkbenchTopbar.jsx"), "utf8");

it("renders the page title with the authenticated user's existing display-name fallback", () => {
  // Stage 1A: the shared top bar renders the title the page builds.
  expect(page).toContain("title={`${pageTitle} — ${displayName}`}");
  // ADR 0008 stage 2: the title class comes from the section preset; Diseño ("pd", the default) keeps a div.pd-page-title.
  expect(topbar).toContain("<TitleTag className={classes.title}>{title}</TitleTag>");
  expect(topbar).toMatch(/pd: \{[\s\S]*?TitleTag: "div", title: "pd-page-title"/);
  expect(topbar).toContain('section = "pd"');
  expect(page).toContain("user?.user_metadata?.display_name ||");
  expect(page).toContain("user?.displayName ||");
  expect(page).toContain('user?.email?.split("@")[0] ||');
  expect(page).toContain('"Disenador";');
});
