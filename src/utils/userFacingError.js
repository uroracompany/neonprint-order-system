// Traduce errores tecnicos (Postgres, red, 5xx) a mensajes claros para el usuario final.
// Los mensajes de negocio (excepciones en espanol levantadas por las RPC) se conservan tal cual.

import { NETWORK_UNAVAILABLE_CODE, SESSION_EXPIRED_CODE } from "./resilientFetch";
import { fixSpanishAccents } from "./spanishText";

const READABLE_CLIENT_ERROR_CODES = new Set([NETWORK_UNAVAILABLE_CODE, SESSION_EXPIRED_CODE]);

export const GENERIC_SERVER_MESSAGE = "El servicio no está disponible en este momento. Inténtalo de nuevo en unos minutos.";

const TECHNICAL_PATTERNS = [
  /schema "[^"]*" does not exist/i,
  /(relation|table|column|function|type|role) "?[^"\s]+"? (does not exist|already exists)/i,
  /violates (check|foreign key|unique|not-null|exclusion)/i,
  /duplicate key value/i,
  /null value in column/i,
  /permission denied/i,
  /row-level security/i,
  /syntax error/i,
  /invalid input syntax/i,
  /\bPGRST\d+/i,
  /could not find the function .* in the schema cache/i,
  /\bSQLSTATE\b/i,
  /\bdeadlock\b/i,
  /could not (connect|serialize|obtain)/i,
  /canceling statement/i,
  /\bJWT\b/i,
  /failed to fetch|fetch failed|networkerror|load failed/i,
  /\b(ECONNREFUSED|ETIMEDOUT|ENOTFOUND)\b/i,
];

export const isTechnicalMessage = (message) => {
  const text = String(message || "");
  return TECHNICAL_PATTERNS.some((pattern) => pattern.test(text));
};

export const isServerSideError = (error) => {
  const status = Number(error?.status ?? error?.statusCode);
  return Number.isFinite(status) && status >= 500;
};

export const buildSupportReference = () => {
  const bytes = typeof crypto !== "undefined" && crypto.getRandomValues
    ? crypto.getRandomValues(new Uint8Array(4))
    : Uint8Array.from({ length: 4 }, () => Math.floor(Math.random() * 256));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
};

/**
 * Devuelve { message, reference, technical }.
 * - Error tecnico o 5xx: mensaje generico + codigo de referencia (se registra en consola para soporte).
 * - Mensaje de negocio: se conserva.
 */
export const toUserMessage = (error, fallback = GENERIC_SERVER_MESSAGE, { context = "" } = {}) => {
  const rawMessage = typeof error === "string" ? error : error?.message;
  // Connection and session errors already carry a clear message (resilientFetch, ADR-0006).
  if (READABLE_CLIENT_ERROR_CODES.has(error?.code) && rawMessage) {
    return { message: rawMessage, reference: null, technical: false };
  }
  const technical = isServerSideError(error) || isTechnicalMessage(rawMessage);
  if (!technical) {
    return { message: fixSpanishAccents(rawMessage || fallback), reference: null, technical: false };
  }
  const reference = buildSupportReference();
  console.error(`[${context || "error"}] ref=${reference}`, {
    code: error?.code || null,
    status: error?.status ?? null,
    message: rawMessage || null,
  });
  return {
    message: `${fallback === GENERIC_SERVER_MESSAGE || !fallback ? GENERIC_SERVER_MESSAGE : fallback} (Ref. ${reference})`,
    reference,
    technical: true,
  };
};
