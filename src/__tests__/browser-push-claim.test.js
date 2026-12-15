import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("browser push: a subscription always belongs to the person signed in on that browser", () => {
  const migration = read("supabase/migrations/20261216120000_claim_push_subscription.sql");
  const edge = read("supabase/functions/browser-push/index.ts");
  const cleanup = read("src/utils/pushSubscriptionCleanup.js");
  const auth = read("src/utils/authManager.js");

  it("hands a subscription over only when the caller proves possession of its keys", () => {
    expect(migration).toContain("security definer");
    expect(migration).toMatch(/v_existing\.p256dh is distinct from p_p256dh or v_existing\.auth_key is distinct from p_auth_key/);
    expect(migration).toContain("raise exception 'FORBIDDEN'");
    expect(migration).toMatch(/delete from private\.push_delivery_jobs[\s\S]*status in \('pending', 'processing'\)/);
    expect(migration).toMatch(/revoke all on function public\.claim_push_subscription\(text, text, text\) from public, anon/);
    expect(migration).toMatch(/grant execute on function public\.claim_push_subscription\(text, text, text\) to authenticated/);
  });

  it("subscribe goes through the claim RPC instead of a plain upsert", () => {
    expect(edge).toContain('rpc("claim_push_subscription"');
    expect(edge).not.toContain('.upsert(');
  });

  it("releases the device subscription on sign-out without blocking it", () => {
    expect(cleanup).toContain('delete().eq("endpoint", endpoint)');
    expect(cleanup).toContain("subscription.unsubscribe()");
    expect(cleanup).toMatch(/catch \{/);
    expect(auth).toContain("releasePushSubscriptionOnSignOut");
  });
});
