import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OrderReturnHandoffPanel } from "../components/orders/OrderReturnHandoff";

const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("return reason shown once in Designer (F2-02)", () => {
  afterEach(cleanup);
  const handoff = { id: "h1", cashier_name: "Caja Uno", return_reason: "Falta el logo en alta resolución." };

  it("keeps who returned it but omits the reason when the page banner already shows it", () => {
    render(<OrderReturnHandoffPanel incomingHandoff={handoff} hideIncomingReason />);
    expect(screen.getByText("Devuelta por Caja Uno")).toBeInTheDocument();
    expect(screen.queryByText(handoff.return_reason)).not.toBeInTheDocument();
  });

  it("still shows the reason by default (Caja and the shared order detail)", () => {
    render(<OrderReturnHandoffPanel incomingHandoff={handoff} />);
    expect(screen.getByText(handoff.return_reason)).toBeInTheDocument();
  });

  it("shows the separate reason card only when neither the banner nor the handoff box shows it", () => {
    const designer = read("src/pages/page-designer.jsx");
    expect(designer).toContain('const reasonInBanner = nextAction?.id === "returned" && Boolean(returnedReason);');
    expect(designer).toContain("{isReturnedOrder(order) && !reasonInBanner && !returnHandoff?.return_reason && (");
    expect(designer).toContain("hideIncomingReason={reasonInBanner}");
  });
});

describe("Caja metric cards are not rebuilt on every keystroke (F2-06)", () => {
  it("declares MetricCard and its accents at module scope, outside PageQuote", () => {
    const quote = read("src/pages/page-quote.jsx");
    const pageStart = quote.indexOf("export default function PageQuote()");
    // ADR 0008: the card is the shared WorkbenchMetricCard (imported, so module scope); Caja's accents stay at module scope.
    expect(quote).toContain('from "../components/workbench/WorkbenchPrimitives"');
    expect(quote.indexOf("\nconst QUOTE_METRIC_ACCENTS = [")).toBeGreaterThan(-1);
    expect(quote.indexOf("\nconst QUOTE_METRIC_ACCENTS = [")).toBeLessThan(pageStart);
    expect(quote.slice(pageStart)).not.toMatch(/\n\s+function \w*MetricCard\(/);
  });
});

describe("files API cold start (F1-05)", () => {
  it("loads sharp only when an image is processed", () => {
    for (const path of ["server/storage-gateway.js", "server/order-asset-preview.js"]) {
      const source = read(path);
      expect(source, path).not.toMatch(/^import sharp from "sharp";/m);
      expect(source, path).toContain('import { loadSharp } from "./lazy-sharp.js";');
      expect(source, path).toContain("const sharp = await loadSharp();");
    }
    expect(read("server/lazy-sharp.js")).toContain('import("sharp")');
  });
});
