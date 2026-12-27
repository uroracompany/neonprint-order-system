import { beforeEach, describe, expect, it, vi } from "vitest";
import { Buffer } from "node:buffer";
import sharp from "sharp";
import { getDesignerPreviewObjectPath } from "../../server/order-asset-preview.js";

const { createClient } = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient,
}));

import { handleResolveOrderAssetDownload } from "../../server/storage-gateway.js";

const orderId = "11111111-1111-4111-8111-111111111111";
const designerId = "22222222-2222-4222-8222-222222222222";

const makeQuery = (result) => {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    single: vi.fn(async () => result),
    maybeSingle: vi.fn(async () => result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return query;
};

// Like Supabase Storage: only what exists can be signed.
const makeStorage = (stored = []) => {
  const paths = [...stored];
  return {
    paths,
    list: vi.fn().mockResolvedValue({ data: [], error: null }),
    upload: vi.fn(async (path) => { paths.push(path); return { error: null }; }),
    createSignedUrl: vi.fn(async (path) => (paths.includes(path)
      ? { data: { signedUrl: `https://supabase.example/${path}` }, error: null }
      : { data: null, error: { message: "Object not found" } })),
  };
};

const makeFileRecord = (provider) => ({
  id: "33333333-3333-4333-8333-333333333333",
  order_id: orderId,
  provider,
  bucket: provider === "supabase" ? "order-docs" : "r2-order-files",
  object_key: `orders/${orderId}/files/design.png`,
  original_filename: "design.png",
  content_type: "image/png",
  category: "design",
  status: "uploaded",
  deleted_at: null,
});

const makeOrder = (ownerId = designerId) => ({
  id: orderId,
  designer_id: ownerId,
  status: "in_Design",
  is_archived: false,
  is_archived_admin: false,
  operational_status: "active",
});

const configureAuthenticatedClient = (supabaseAdmin) => {
  supabaseAdmin.auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: designerId } },
      error: null,
    }),
  };
  createClient.mockReturnValue(supabaseAdmin);
};

const makeAuthEnv = (overrides = {}) => ({
  authHeader: "Bearer test-token",
  SUPABASE_URL: "https://supabase.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  ...overrides,
});

describe("authenticated Designer preview resolution", () => {
  beforeEach(() => {
    createClient.mockReset();
  });

  it.each(["supabase", "r2"])("creates and signs a private %s WebP sidecar", async (provider) => {
    const fileRecord = makeFileRecord(provider);
    const order = makeOrder();
    const source = await sharp({
      create: {
        width: 80,
        height: 40,
        channels: 3,
        background: "#0f766e",
      },
    }).png().toBuffer();
    const storage = makeStorage([fileRecord.object_key]);
    const supabaseAdmin = {
      from: vi.fn((table) => makeQuery({
        data: table === "orders"
          ? order
          : table === "profiles"
            ? { id: designerId, role: "designer", employment_status: true }
            : [fileRecord],
        error: null,
      })),
      storage: { from: vi.fn(() => storage) },
    };
    configureAuthenticatedClient(supabaseAdmin);
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn(async (_url, options = {}) => {
      if (options.method === "HEAD") return new Response(null, { status: 404 });
      if (options.method === "PUT") return new Response(null, { status: 200 });
      return new Response(source, { headers: { "content-length": String(source.length) } });
    });
    globalThis.fetch = fetchMock;

    try {
      const result = await handleResolveOrderAssetDownload(
        { assetId: fileRecord.id, variant: "preview" },
        makeAuthEnv({
          R2_ACCOUNT_ID: "account-id",
          R2_ACCESS_KEY_ID: "access-key",
          R2_SECRET_ACCESS_KEY: "secret-key",
          R2_BUCKET: "r2-order-files",
        }),
      );

      const previewPath = getDesignerPreviewObjectPath({
        orderId,
        provider,
        bucket: fileRecord.bucket,
        objectKey: fileRecord.object_key,
      });
      expect(result.status).toBe(200);
      expect(result.body.url).toContain(previewPath);
      expect(storage.paths).toEqual([fileRecord.object_key, ...(provider === "supabase" ? [previewPath] : [])]);
      if (provider === "supabase") {
        expect(storage.upload).toHaveBeenCalledWith(previewPath, expect.anything(), expect.objectContaining({
          contentType: "image/webp",
          upsert: true,
        }));
        expect(Buffer.isBuffer(storage.upload.mock.calls[0][1])).toBe(true);
      } else {
        expect(fetchMock.mock.calls.some(([, options]) => options?.method === "PUT")).toBe(true);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("signs the light Voucher that is already stored in one trip, without looking for it or creating it again", async () => {
    const fileRecord = { ...makeFileRecord("supabase"), bucket: "order-previews", category: "preview", object_key: `orders/${orderId}/preview/voucher.png` };
    const previewPath = getDesignerPreviewObjectPath({ orderId, provider: "supabase", bucket: fileRecord.bucket, objectKey: fileRecord.object_key });
    const storage = makeStorage([fileRecord.object_key, previewPath]);
    configureAuthenticatedClient({
      from: vi.fn((table) => makeQuery({
        data: { orders: makeOrder(), profiles: { id: designerId, role: "designer", employment_status: true } }[table] || [fileRecord],
        error: null,
      })),
      storage: { from: vi.fn(() => storage) },
    });

    const result = await handleResolveOrderAssetDownload({ assetId: fileRecord.id, variant: "preview" }, makeAuthEnv());

    expect(result.status).toBe(200);
    expect(result.body.url).toBe(`https://supabase.example/${previewPath}`);
    expect(storage.createSignedUrl).toHaveBeenCalledOnce();
    expect(storage.list).not.toHaveBeenCalled();
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it.each(["supabase", "r2"])("rejects traversal preview keys before %s storage access", async (provider) => {
    const unsafeKeys = [
      `orders/${orderId}/files/../../33333333-3333-4333-8333-333333333333/design.png`,
      `orders/${orderId}/files/%2e%2e/%2e%2e/33333333-3333-4333-8333-333333333333/design.png`,
      `orders/${orderId}/files/%252e%252e/%252e%252e/33333333-3333-4333-8333-333333333333/design.png`,
      `orders/${orderId}/files/..\\..\\33333333-3333-4333-8333-333333333333\\design.png`,
      `orders/${orderId}/files/..%5c..%5c33333333-3333-4333-8333-333333333333%5cdesign.png`,
    ];
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    try {
      for (const objectKey of unsafeKeys) {
        const fileRecord = { ...makeFileRecord(provider), object_key: objectKey };
        const storage = {
          from: vi.fn(),
        };
        const supabaseAdmin = {
          from: vi.fn((table) => makeQuery({
            data: table === "orders"
              ? makeOrder()
              : table === "profiles"
                ? { id: designerId, role: "designer", employment_status: true }
                : [fileRecord],
            error: null,
          })),
          storage,
        };
        configureAuthenticatedClient(supabaseAdmin);

        const result = await handleResolveOrderAssetDownload(
          { assetId: fileRecord.id, variant: "preview" },
          makeAuthEnv(),
        );

        expect(result.status).toBe(400);
        expect(result.body.code).toBe("INVALID_ASSET_PATH");
        expect(storage.from).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();

        const originalResult = await handleResolveOrderAssetDownload(
          { assetId: fileRecord.id, variant: "original" },
          makeAuthEnv(),
        );
        expect(originalResult.status).toBe(400);
        expect(originalResult.body.code).toBe("INVALID_ASSET_PATH");
        expect(storage.from).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("denies preview generation when the user cannot access the canonical order", async () => {
    const fileRecord = makeFileRecord("supabase");
    const storage = { from: vi.fn() };
    const supabaseAdmin = {
      from: vi.fn((table) => makeQuery({
        data: table === "orders"
          ? makeOrder("other-designer")
          : table === "profiles"
            ? { id: designerId, role: "designer", employment_status: true }
            : [fileRecord],
        error: null,
      })),
      storage,
    };
    configureAuthenticatedClient(supabaseAdmin);

    const result = await handleResolveOrderAssetDownload(
      { assetId: fileRecord.id, variant: "preview" },
      makeAuthEnv(),
    );

    expect(result.status).toBe(403);
    expect(storage.from).not.toHaveBeenCalled();
  });

  it("keeps PDF on its canonical signed URL and rejects unsupported variants", async () => {
    const fileRecord = {
      ...makeFileRecord("supabase"),
      original_filename: "design.pdf",
      object_key: `orders/${orderId}/files/design.pdf`,
      content_type: "application/pdf",
    };
    const createSignedUrl = vi.fn(async (path) => ({
      data: { signedUrl: `https://supabase.example/${path}` },
      error: null,
    }));
    const supabaseAdmin = {
      from: vi.fn((table) => makeQuery({
        data: table === "orders"
          ? makeOrder()
          : table === "profiles"
            ? { id: designerId, role: "designer", employment_status: true }
            : [fileRecord],
        error: null,
      })),
      storage: { from: vi.fn(() => ({ createSignedUrl })) },
    };
    configureAuthenticatedClient(supabaseAdmin);

    const pdfResult = await handleResolveOrderAssetDownload(
      { assetId: fileRecord.id, variant: "preview" },
      makeAuthEnv(),
    );
    const unsupportedResult = await handleResolveOrderAssetDownload(
      { assetId: fileRecord.id, variant: "unknown" },
      makeAuthEnv(),
    );

    expect(pdfResult.status).toBe(200);
    expect(createSignedUrl).toHaveBeenCalledWith(fileRecord.object_key, expect.any(Number), { download: false });
    expect(unsupportedResult.status).toBe(400);
  });
});
