import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GENERIC_SERVER_MESSAGE,
  isServerSideError,
  isTechnicalMessage,
  toUserMessage,
} from "../utils/userFacingError";

afterEach(() => vi.restoreAllMocks());

describe("userFacingError", () => {
  it("oculta mensajes tecnicos de Postgres y PostgREST", () => {
    [
      'schema "private" does not exist',
      'relation "public.orders" does not exist',
      'null value in column "client_id" violates not-null constraint',
      "duplicate key value violates unique constraint",
      "permission denied for function foo",
      "PGRST202: Could not find the function",
      "Failed to fetch",
    ].forEach((text) => expect(isTechnicalMessage(text)).toBe(true));
  });

  it("conserva los mensajes de negocio en espanol", () => {
    [
      "Los datos obligatorios de la orden no son válidos.",
      "Las órdenes de Diseño Externo requieren al menos un archivo.",
      "La reserva del archivo previo no es válida o expiró",
    ].forEach((text) => {
      expect(isTechnicalMessage(text)).toBe(false);
      expect(toUserMessage(new Error(text))).toEqual({ message: text, reference: null, technical: false });
    });
  });

  it("detecta errores 5xx por status", () => {
    expect(isServerSideError({ status: 500 })).toBe(true);
    expect(isServerSideError({ status: 503 })).toBe(true);
    expect(isServerSideError({ status: 400 })).toBe(false);
    expect(isServerSideError(new Error("x"))).toBe(false);
  });

  it("devuelve mensaje generico con referencia y lo registra sin mostrar el detalle", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = toUserMessage(new Error('schema "private" does not exist'), undefined, { context: "crear-orden" });
    expect(result.technical).toBe(true);
    expect(result.message).toContain(GENERIC_SERVER_MESSAGE);
    expect(result.message).toMatch(/\(Ref\. [0-9A-F]{8}\)$/);
    expect(result.message).not.toMatch(/schema|private/i);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("dice que no se hizo cuando la base estaba saturada, venga como venga el error", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    ["57014", "25P02", "53300", "PGRST003"].forEach((code) => {
      expect(toUserMessage({ code, message: "current transaction is aborted" }, "No se pudo guardar.").message)
        .toBe("El servidor está lento y no llegó a hacerlo. Inténtalo otra vez en un momento.");
    });
    expect(toUserMessage({ code: "XX000", message: "algo interno" }, "No se pudo guardar.").message).toMatch(/^No se pudo guardar\. \(Ref/);
    expect(toUserMessage({ code: "P0001", message: "Falta la factura" }).message).toBe("Falta la factura");
    expect(isTechnicalMessage("Timed out acquiring connection from connection pool.")).toBe(true);
  });

  it("usa el fallback recibido cuando no hay mensaje", () => {
    expect(toUserMessage(null, "No se pudo crear la orden.").message).toBe("No se pudo crear la orden.");
  });
});
