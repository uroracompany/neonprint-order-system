import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (path) => readFileSync(path, "utf8");

const listSourceFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === "__tests__" ? [] : listSourceFiles(path);
  return /\.(jsx?|css)$/.test(name) ? [path] : [];
});

describe("Day 6 regression contracts", () => {
  it("ships no broken characters (U+FFFD) in application code", () => {
    // Caja showed "Autorizada para enviar a Producci�n" and a "�" counter: bytes lost in an old edit.
    const broken = listSourceFiles("src").filter((path) => read(path).includes("�"));
    expect(broken).toEqual([]);
  });

  it("shows the job description to Entrega and Caja", () => {
    const delivery = read("src/pages/page-delivery.jsx");
    expect(delivery).toMatch(/<dt>Descripción del trabajo<\/dt>\s*<dd>\{order\.description\?\.trim\(\) \|\| "Sin descripción del trabajo"\}<\/dd>/);

    const quote = read("src/pages/page-quote.jsx");
    const panel = quote.slice(quote.indexOf("const QuoteOrderInfoPanel"), quote.indexOf("function QuoteOrderVoucherContent"));
    expect(panel).toContain("Descripción del trabajo");
    expect(panel).toContain('{order.delivery_date ? formatDate(order.delivery_date) : "Por definir"}');
  });

  it("finishes a first production completion in one window (F1-09)", () => {
    const production = read("src/pages/page-production.jsx");
    expect(production).toContain("if (!reworkHandoffsReady || reworkHandoff?.returning_delivery_id) setShowLastFileConfirm(true);");
    expect(production).toContain("else setAssignDeliveryOpen(true);");
    expect(production).toContain('confirmLabel="Completar y enviar a Entrega"');
    expect(production).toMatch(/role="dialog" aria-modal="true" aria-labelledby="pp-last-file-confirm-title"/);
  });

  it("names each rework checkbox after the file's reference name and area (F3-03)", () => {
    const delivery = read("src/pages/page-delivery.jsx");
    expect(delivery).toContain("aria-label={`Devolver ${referenceName || rawName} (${areaLabel})`}");
    expect(delivery).toContain('{referenceName || displayName}</strong>');
  });

  it("only asks the designer to wait for a save while one is in progress (F1-20)", () => {
    const designer = read("src/pages/page-designer.jsx");
    expect(designer).toMatch(/: filesSaving\s*\?\s*"Espera a que termine el guardado de archivos\."/);
  });
});
