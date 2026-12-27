import { beforeEach, describe, expect, it, vi } from "vitest";
import { Buffer } from "node:buffer";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

import { handleResolveOrderAssetDownload } from "../../server/storage-gateway.js";

// F1-05: the voucher link was resolved in 5-6 sequential round trips. The file, its order and the user's profile are
// now read while the session is verified; these tests pin both the overlap and that nothing leaks without a session.

const orderId = "11111111-1111-4111-8111-111111111111";
const quoteId = "44444444-4444-4444-8444-444444444444";
const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const tokenFor = (sub) => `${base64url({ alg: "HS256" })}.${base64url({ sub })}.signature`;

const fileRecord = {
  id: "33333333-3333-4333-8333-333333333333",
  order_id: orderId,
  provider: "supabase",
  bucket: "order-docs",
  object_key: `orders/${orderId}/payment/voucher.png`,
  original_filename: "voucher.png",
  content_type: "image/png",
  category: "payment",
  status: "uploaded",
  deleted_at: null,
};
const order = { id: orderId, quote_id: quoteId, status: "in_Quote", is_archived: false, is_archived_admin: false, operational_status: "active" };
const profile = { id: quoteId, name: "Caja", email: null, role: "quote", employment_status: true, deleted_at: null };

const makeQuery = (result, log, table) => {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    limit: vi.fn(() => query),
    in: vi.fn(() => query),
    single: vi.fn(async () => { log.push(`${table}:read`); return result; }),
    then: (resolve, reject) => { log.push(`${table}:read`); return Promise.resolve(result).then(resolve, reject); },
  };
  return query;
};

const sign = vi.fn(async () => ({ data: { signedUrl: "https://signed.example/voucher.png" }, error: null }));
const makeClient = ({ getUser, log }) => ({
  auth: { getUser },
  from: vi.fn((table) => {
    if (table === "order_files") return makeQuery({ data: [fileRecord], error: null }, log, table);
    if (table === "orders") return makeQuery({ data: order, error: null }, log, table);
    if (table === "profiles") return makeQuery({ data: profile, error: null }, log, table);
    return makeQuery({ data: [], error: null }, log, table);
  }),
  storage: {
    from: vi.fn(() => ({
      createSignedUrl: sign,
    })),
  },
});

const env = (token) => ({
  authHeader: `Bearer ${token}`,
  SUPABASE_URL: "https://supabase.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
});

describe("voucher link resolution latency (F1-05)", () => {
  beforeEach(() => createClient.mockReset());

  it("reads the file, the order and the profile while the session is still being verified", async () => {
    const log = [];
    let releaseAuth;
    const getUser = vi.fn(() => new Promise((resolve) => { releaseAuth = () => { log.push("auth:verified"); resolve({ data: { user: { id: quoteId } }, error: null }); }; }));
    createClient.mockReturnValue(makeClient({ getUser, log }));

    const pending = handleResolveOrderAssetDownload({ assetRef: `supabase://order-docs/${fileRecord.object_key}` }, env(tokenFor(quoteId)));
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Before the token check answers, the three reads have already gone out.
    expect(log).toEqual(expect.arrayContaining(["order_files:read", "orders:read", "profiles:read"]));
    expect(log).not.toContain("auth:verified");

    releaseAuth();
    const response = await pending;
    expect(response.status).toBe(200);
    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it("returns the same 401 as before for an invalid session and never the file", async () => {
    const log = [];
    const getUser = vi.fn(async () => ({ data: { user: null }, error: { message: "invalid JWT" } }));
    createClient.mockReturnValue(makeClient({ getUser, log }));

    const response = await handleResolveOrderAssetDownload({ assetRef: `supabase://order-docs/${fileRecord.object_key}` }, env(tokenFor(quoteId)));
    expect(response.status).toBe(401);
    expect(JSON.stringify(response.body ?? response)).not.toContain("signed.example");
  });

  it("downloads with the name that was asked for, and always with the type of the stored file", async () => {
    createClient.mockReturnValue(makeClient({ getUser: async () => ({ data: { user: { id: quoteId } }, error: null }), log: [] }));
    const nameOf = async (payload) => {
      await handleResolveOrderAssetDownload({ assetRef: `supabase://order-docs/${fileRecord.object_key}`, ...payload }, env(tokenFor(quoteId)));
      return sign.mock.lastCall[2].download;
    };
    const extension = fileRecord.original_filename.match(/\.\w+$/)[0];
    expect(await nameOf({ download: true, downloadName: "106B1F9B Colmado - Banner.exe" })).toBe(`106B1F9B Colmado - Banner.exe${extension}`);
    expect(await nameOf({ download: true, downloadName: `../a:b${extension}` })).toBe(`.. a b${extension}`);
    expect(await nameOf({ download: true, downloadName: `47055AD2 Peluquería Doña Iris & Ñico #2 100% - Baño${extension}` }))
      .toBe(`47055AD2 Peluqueria Dona Iris y Nico 2 100 - Bano${extension}`);
    expect(await nameOf({ download: true })).toBe(fileRecord.original_filename);
    expect(await nameOf({ downloadName: "Banner" })).toBe(false);
  });

  it("does not trust the token's claimed subject: a different verified user gets their own profile", async () => {
    const log = [];
    const otherUser = "55555555-5555-4555-8555-555555555555";
    const getUser = vi.fn(async () => ({ data: { user: { id: otherUser } }, error: null }));
    const client = makeClient({ getUser, log });
    const profileReads = [];
    const originalFrom = client.from;
    client.from = vi.fn((table) => {
      const query = originalFrom(table);
      if (table === "profiles") {
        const originalEq = query.eq;
        query.eq = vi.fn((column, value) => { profileReads.push(value); return originalEq(column, value); });
      }
      return query;
    });
    createClient.mockReturnValue(client);

    await handleResolveOrderAssetDownload({ assetRef: `supabase://order-docs/${fileRecord.object_key}` }, env(tokenFor(quoteId)));
    // The early read used the claimed subject; the profile actually used belongs to the verified user.
    expect(profileReads).toEqual([quoteId, otherUser]);
  });
});
