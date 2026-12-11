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
    mocks.adminApiFetch.mockResolvedValueOnce({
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
});
