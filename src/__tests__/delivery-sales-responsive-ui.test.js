import { describe, expect, it } from "vitest";
import { readProjectFile } from "../test-utils/read-project-file.js";

describe("Sales responsive UI contracts", () => {
  const sellerCss = readProjectFile("src/css-components/page-seller.css");
  const sellerPage = readProjectFile("src/pages/pages-seller.jsx");

  it("keeps Sales actions labelled while their mobile representation is compact", () => {
    // The header of the order board names every button, also where a narrow screen hides its text.
    const header = readProjectFile("src/components/workbench/orderboard/BoardHeader.jsx");
    expect(header).toContain('aria-label="Recargar"');
    expect(header).toContain('aria-label="Cerrar sesión"');
    expect(header).toContain("aria-label={label}");
    expect(sellerPage).not.toContain("<span>Mi perfil</span>");
  });

  it("contains the dense tables of the shared workbench instead of overflowing the viewport", () => {
    expect(sellerCss).toContain(".ps-table-wrap {");
    expect(sellerCss).toContain("overscroll-behavior-inline: contain;");
    expect(sellerCss).toContain(".ps-table {\n  min-width: 760px;");
  });
});
