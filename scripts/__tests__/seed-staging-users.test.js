// @vitest-environment node

import { describe, expect, it } from "vitest";
import { PRODUCTION_SUPABASE_HOST } from "../validate-supabase-client-env.mjs";
import {
  STAGING_EMAIL_DOMAIN,
  STAGING_USER_ROLES,
  generatePassword,
  seedStagingUsers,
  stagingEmailFor,
} from "../seed-staging-users.mjs";

describe("generatePassword", () => {
  it("produces long, unambiguous, non-repeating passwords", () => {
    const first = generatePassword();
    const second = generatePassword();
    expect(first).toHaveLength(24);
    expect(first).toMatch(/^[A-HJ-NP-Za-km-z2-9]+$/);
    expect(first).not.toBe(second);
  });
});

describe("staging users", () => {
  it("covers every application role with a reserved .test email", () => {
    expect(STAGING_USER_ROLES).toEqual(expect.arrayContaining([
      "admin", "semi_admin", "seller", "designer", "quote",
      "digital_producer", "dtf_producer", "ploteo_producer", "delivery",
    ]));
    expect(stagingEmailFor("seller")).toBe(`seller@${STAGING_EMAIL_DOMAIN}`);
    expect(STAGING_EMAIL_DOMAIN.endsWith(".test")).toBe(true);
  });

  it("refuses production targets and requires explicit confirmation", async () => {
    const production = `postgresql://postgres.${PRODUCTION_SUPABASE_HOST.split(".")[0]}:pw@host.pooler.supabase.com:5432/postgres`;
    await expect(seedStagingUsers({ connectionString: production, confirm: true })).rejects.toThrow(/PRODUCTION/);
    await expect(seedStagingUsers({
      connectionString: "postgresql://postgres.stagingref:pw@host.pooler.supabase.com:5432/postgres",
    })).rejects.toThrow(/confirm-staging/);
  });
});
