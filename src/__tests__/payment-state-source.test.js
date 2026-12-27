import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const readSource = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("payment state integration source guards", () => {
  it("no mantiene notificaciones frontend de exito que duplican el trigger de pagos", () => {
    const source = readSource("src/pages/page-quote.jsx");

    expect(source).not.toContain("partial_payment_confirmation");
    expect(source).not.toContain("paid_payment_confirmation");
    expect(source).not.toContain("Pago parcial registrado");
    expect(source).not.toContain("Pago confirmado");
  });

});
