// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import { PRODUCTION_SUPABASE_HOST } from "../validate-supabase-client-env.mjs";
import {
  classifySupabaseTarget,
  evaluateDevEnvironment,
  runDevEnvironmentGuard,
} from "../dev-environment-guard.mjs";

const productionUrl = `https://${PRODUCTION_SUPABASE_HOST}`;
const stagingUrl = "https://staging-project.supabase.co";

describe("classifySupabaseTarget", () => {
  it.each([
    ["", "missing"],
    ["   ", "missing"],
    ["not a url", "invalid"],
    [productionUrl, "production"],
    [productionUrl.toUpperCase(), "production"],
    ["http://127.0.0.1:54321", "local"],
    ["http://localhost:54321", "local"],
    [stagingUrl, "remote"],
  ])("classifies %j as %s", (value, expected) => {
    expect(classifySupabaseTarget(value)).toBe(expected);
  });
});

describe("evaluateDevEnvironment", () => {
  it("accepts staging and local targets silently", () => {
    expect(evaluateDevEnvironment({ VITE_SUPABASE_URL: stagingUrl, SUPABASE_URL: stagingUrl }).level).toBe("ok");
    expect(evaluateDevEnvironment({ VITE_SUPABASE_URL: "http://127.0.0.1:54321" }).level).toBe("ok");
  });

  it("warns by default when development points at production", () => {
    const result = evaluateDevEnvironment({ VITE_SUPABASE_URL: productionUrl, SUPABASE_URL: stagingUrl });
    expect(result.level).toBe("warn");
    expect(result.productionVars).toEqual(["VITE_SUPABASE_URL"]);
  });

  it("calls out the service-role risk for server-side production targets", () => {
    const result = evaluateDevEnvironment({
      VITE_SUPABASE_URL: stagingUrl,
      SUPABASE_URL: productionUrl,
      SUPABASE_SERVICE_ROLE_KEY: "placeholder",
    });
    expect(result.level).toBe("warn");
    expect(result.messages.join(" ")).toMatch(/SERVICE_ROLE/);
  });

  it("blocks in strict mode and never prints the production URL", () => {
    const result = evaluateDevEnvironment({
      NEONPRINT_DEV_STRICT: "1",
      VITE_SUPABASE_URL: productionUrl,
      SUPABASE_URL: productionUrl,
    });
    expect(result.level).toBe("block");
    expect(result.messages.join(" ")).not.toContain(PRODUCTION_SUPABASE_HOST);
  });

  it("lets strict mode continue only with explicit acknowledgement", () => {
    const result = evaluateDevEnvironment({
      NEONPRINT_DEV_STRICT: "true",
      ALLOW_PRODUCTION_DEV: "1",
      VITE_SUPABASE_URL: productionUrl,
    });
    expect(result.level).toBe("warn");
  });
});

describe("runDevEnvironmentGuard", () => {
  it("logs a banner for production targets and stays quiet otherwise", () => {
    const log = { warn: vi.fn(), error: vi.fn() };
    const quiet = runDevEnvironmentGuard({
      root: "/nonexistent-neonprint-root",
      processEnv: { VITE_SUPABASE_URL: stagingUrl },
      log,
    });
    expect(quiet.level).toBe("ok");
    expect(log.warn).not.toHaveBeenCalled();

    const loud = runDevEnvironmentGuard({
      root: "/nonexistent-neonprint-root",
      processEnv: { VITE_SUPABASE_URL: productionUrl, NEONPRINT_DEV_STRICT: "1" },
      log,
    });
    expect(loud.level).toBe("block");
    expect(log.error).toHaveBeenCalled();
  });
});
