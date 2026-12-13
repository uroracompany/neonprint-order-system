// @vitest-environment node

import { Buffer } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import {
  PRODUCTION_SUPABASE_HOST,
  validateSupabaseClientEnv,
} from "../validate-supabase-client-env.mjs";

const syntheticPreviewEnv = {
  VITE_SUPABASE_URL: "https://food-taster-project.supabase.co",
  VITE_SUPABASE_ANON_KEY: "sb_publishable_food_taster_placeholder",
  VERCEL_ENV: "preview",
};

function createAnonJwt(role = "anon") {
  const payload = Buffer.from(JSON.stringify({ role })).toString("base64url");
  return `header.${payload}.signature`;
}

describe("validateSupabaseClientEnv", () => {
  it.each([
    ["VITE_SUPABASE_URL", ""],
    ["VITE_SUPABASE_ANON_KEY", "   "],
  ])("rejects a missing or blank %s", (name, value) => {
    expect(() => validateSupabaseClientEnv({
      ...syntheticPreviewEnv,
      [name]: value,
    })).toThrow(new RegExp(name));
  });

  it("rejects malformed URLs without printing their values", () => {
    const malformedUrl = "not-a-real-supabase-url";
    let error;
    try {
      validateSupabaseClientEnv({
        ...syntheticPreviewEnv,
        VITE_SUPABASE_URL: malformedUrl,
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toContain(malformedUrl);
  });

  it("rejects a wrong Production Supabase host", () => {
    expect(() => validateSupabaseClientEnv({
      ...syntheticPreviewEnv,
      VERCEL_ENV: "production",
    })).toThrow(PRODUCTION_SUPABASE_HOST);
  });

  it("rejects non-HTTPS Production URLs", () => {
    expect(() => validateSupabaseClientEnv({
      ...syntheticPreviewEnv,
      VITE_SUPABASE_URL: `http://${PRODUCTION_SUPABASE_HOST}`,
      VERCEL_ENV: "production",
    })).toThrow(/HTTPS/);
  });

  it("accepts the current Production host and a public publishable key", () => {
    expect(validateSupabaseClientEnv({
      VITE_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_HOST}`,
      VITE_SUPABASE_ANON_KEY: "sb_publishable_production_placeholder",
      VERCEL_ENV: "production",
    })).toBe(true);
  });

  it("accepts legacy Supabase anon JWT keys", () => {
    expect(validateSupabaseClientEnv({
      ...syntheticPreviewEnv,
      VITE_SUPABASE_ANON_KEY: createAnonJwt(),
    })).toBe(true);
  });

  it.each([
    "sb_secret_server_only_value",
    createAnonJwt("service_role"),
  ])("rejects server-only keys without echoing the key", (key) => {
    let error;
    try {
      validateSupabaseClientEnv({
        ...syntheticPreviewEnv,
        VITE_SUPABASE_ANON_KEY: key,
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(/public.*anon|service.role|secret/i);
    expect(error.message).not.toContain(key);
  });

  it("warns, but still builds, when Preview targets production and isolation is not enforced", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(validateSupabaseClientEnv({
        ...syntheticPreviewEnv,
        VITE_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_HOST}`,
      })).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).not.toContain(PRODUCTION_SUPABASE_HOST);
    } finally {
      warn.mockRestore();
    }
  });

  it("rejects Preview builds that target production when ENFORCE_PREVIEW_ISOLATION=1", () => {
    expect(() => validateSupabaseClientEnv({
      ...syntheticPreviewEnv,
      VITE_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_HOST}`,
      ENFORCE_PREVIEW_ISOLATION: "1",
    })).toThrow(/Preview.*production/);
  });

  it("accepts a staging Preview build even when isolation is enforced", () => {
    expect(validateSupabaseClientEnv({
      ...syntheticPreviewEnv,
      ENFORCE_PREVIEW_ISOLATION: "1",
    })).toBe(true);
  });

  it("allows local HTTP Supabase only outside Vercel Production", () => {
    expect(validateSupabaseClientEnv({
      ...syntheticPreviewEnv,
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VERCEL_ENV: "development",
    })).toBe(true);
  });
});
