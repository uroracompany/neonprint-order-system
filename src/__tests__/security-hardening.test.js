import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getServerKey as pushKey } from "../../supabase/functions/browser-push/server-key.ts";
import { getServerKey as purgeKey } from "../../supabase/functions/purge-old-orders/server-key.ts";

describe("hardening of the whole site", () => {
  it("no other site can show it inside a frame", () => {
    const { headers } = JSON.parse(readFileSync("vercel.json", "utf8"));
    const covers = (path) => headers.filter(({ source }) => new RegExp(`^${source}$`).test(path));
    for (const path of ["/", "/quote", "/api/files", "/track/abc"]) {
      const [rule, ...others] = covers(path);
      expect(others).toEqual([]);
      const values = Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]));
      expect(values).toMatchObject({ "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff" });
      expect(values["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    }
  });
});

describe.each([["browser-push", pushKey], ["purge-old-orders", purgeKey]])("the key of %s", (_name, getServerKey) => {
  const from = (values) => getServerKey((name) => values[name]);

  it("is the new one, and the old one only while there is no other", () => {
    expect(from({ SUPABASE_SECRET_KEYS: '{"default":"nueva"}', SUPABASE_SERVICE_ROLE_KEY: "vieja" })).toBe("nueva");
    expect(from({ SUPABASE_SECRET_KEYS: "{}", SUPABASE_SERVICE_ROLE_KEY: "vieja" })).toBe("vieja");
    expect(from({ SUPABASE_SECRET_KEYS: "roto", SUPABASE_SERVICE_ROLE_KEY: "vieja" })).toBe("vieja");
    expect(from({})).toBeUndefined();
  });
});
