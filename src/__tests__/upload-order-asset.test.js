import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ adminApiFetch: vi.fn(), supabaseUpload: vi.fn() }));
vi.mock("../utils/adminApi", () => ({ adminApiFetch: mocks.adminApiFetch }));
vi.mock("../../supabaseClient", () => ({
  supabase: { storage: { from: () => ({ uploadToSignedUrl: mocks.supabaseUpload }) } },
}));

import { uploadOrderAsset } from "../utils/uploadOrderAsset";

const file = new File(["design"], "artwork.pdf", { type: "application/pdf" });

describe("uploadOrderAsset diagnostics", () => {
  beforeEach(() => {
    mocks.adminApiFetch.mockReset();
    mocks.supabaseUpload.mockReset();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("identifies initiation failures and redacts URLs and signed tokens", async () => {
    // A 5xx on initiate is retried once before failing.
    mocks.adminApiFetch.mockResolvedValue({
      response: { ok: false, status: 503 },
      result: { error: "R2 not configured https://signed.example/x?X-Amz-Signature=secret token=private" },
    });

    let initiationError;
    try {
      await uploadOrderAsset({ bucket: "order-docs", path: "orders/order-1/files/a.pdf", file });
    } catch (error) {
      initiationError = error;
    }
    expect(initiationError).toMatchObject({ stage: "initiate", status: 503, code: "UPLOAD_INITIATION_FAILED" });
    expect(mocks.adminApiFetch).toHaveBeenCalledTimes(2);
    expect(initiationError.message).not.toContain("https://signed.example");
    expect(initiationError.message).not.toContain("secret");
  });

  it("identifies R2 PUT failures without exposing the presigned URL or response body", async () => {
    mocks.adminApiFetch.mockResolvedValueOnce({
      response: { ok: true, status: 200 },
      result: { provider: "r2", upload: { url: "https://r2.example/object?signature=secret", method: "PUT" } },
    });
    fetch.mockResolvedValueOnce({ ok: false, status: 403, text: async () => "secret response body" });

    let uploadError;
    try {
      await uploadOrderAsset({ bucket: "order-docs", path: "orders/order-1/files/a.pdf", file });
    } catch (error) {
      uploadError = error;
    }
    expect(uploadError).toMatchObject({ stage: "upload", provider: "r2", status: 403, code: "UPLOAD_TRANSFER_FAILED" });
    expect(uploadError.message).not.toContain("https://r2.example");
    expect(uploadError.message).not.toContain("secret response body");
  });

  it("identifies completion failures after the provider upload", async () => {
    mocks.adminApiFetch
      .mockResolvedValueOnce({ response: { ok: true, status: 200 }, result: { provider: "r2", upload: { url: "https://r2.example/object?signature=secret" }, file: { id: "file-1", bucket: "order-docs", object_key: "orders/order-1/design/a.pdf" }, storedUrl: "r2://bucket/orders/order-1/design/a.pdf" } })
      .mockResolvedValueOnce({ response: { ok: false, status: 500 }, result: { error: "Failed" } });
    fetch.mockResolvedValueOnce({ ok: true });

    await expect(uploadOrderAsset({ bucket: "order-docs", path: "orders/order-1/files/a.pdf", file }))
      .rejects.toMatchObject({ stage: "complete", provider: "r2", status: 500, code: "UPLOAD_COMPLETION_FAILED" });
  });

  it("returns the canonical file metadata when requested and reports indeterminate provider progress", async () => {
    const canonicalFile = {
      id: "file-1",
      provider: "supabase",
      bucket: "order-docs",
      object_key: "orders/order-1/files/artwork.pdf",
    };
    mocks.adminApiFetch
      .mockResolvedValueOnce({
        response: { ok: true, status: 200 },
        result: {
          provider: "supabase",
          bucket: "order-docs",
          objectKey: canonicalFile.object_key,
          upload: { path: canonicalFile.object_key, token: "upload-token" },
          file: canonicalFile,
          assetRef: `supabase://order-docs/${canonicalFile.object_key}`,
        },
      })
      .mockResolvedValueOnce({
        response: { ok: true, status: 200 },
        result: { file: canonicalFile, storedUrl: `supabase://order-docs/${canonicalFile.object_key}` },
      });
    mocks.supabaseUpload.mockResolvedValueOnce({ error: null });
    const onProgress = vi.fn();

    const uploaded = await uploadOrderAsset({
      bucket: "order-docs",
      path: "orders/order-1/files/artwork.pdf",
      file,
      returnMetadata: true,
      onProgress,
    });

    expect(uploaded).toMatchObject({
      fileId: "file-1",
      file: canonicalFile,
      assetRef: `supabase://order-docs/${canonicalFile.object_key}`,
      storedUrl: `supabase://order-docs/${canonicalFile.object_key}`,
    });
    expect(onProgress).toHaveBeenCalledWith(null);
    expect(onProgress).toHaveBeenCalledWith(100);
  });

  it("reports R2 transfer bytes and keeps the default stored URL return", async () => {
    const canonicalFile = {
      id: "file-r2",
      provider: "r2",
      bucket: "order-docs",
      object_key: "orders/order-1/files/artwork.pdf",
    };
    mocks.adminApiFetch
      .mockResolvedValueOnce({
        response: { ok: true, status: 200 },
        result: {
          provider: "r2",
          upload: { url: "https://r2.example/upload?signature=secret", method: "PUT", headers: { "Content-Type": "application/pdf" } },
          file: canonicalFile,
          storedUrl: `r2://order-docs/${canonicalFile.object_key}`,
        },
      })
      .mockResolvedValueOnce({
        response: { ok: true, status: 200 },
        result: { file: canonicalFile, storedUrl: `r2://order-docs/${canonicalFile.object_key}` },
      });
    class FakeXmlHttpRequest {
      upload = {};
      status = 200;
      headers = {};
      open(method, url) { this.method = method; this.url = url; }
      setRequestHeader(name, value) { this.headers[name] = value; }
      send(body) {
        this.body = body;
        this.upload.onprogress({ lengthComputable: true, loaded: 3, total: 6 });
        this.upload.onprogress({ lengthComputable: true, loaded: 6, total: 6 });
        this.onload();
      }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXmlHttpRequest);
    const onProgress = vi.fn();

    const uploadedUrl = await uploadOrderAsset({
      bucket: "order-docs",
      path: "orders/order-1/files/artwork.pdf",
      file,
      onProgress,
    });

    expect(uploadedUrl).toBe(`r2://order-docs/${canonicalFile.object_key}`);
    expect(onProgress).toHaveBeenCalledWith(50);
    expect(onProgress).toHaveBeenCalledWith(100);
  });
});
