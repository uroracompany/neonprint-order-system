import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { resolveOrderAssetUrl, openOrderAssetUrl } = vi.hoisted(() => ({
  resolveOrderAssetUrl: vi.fn(),
  openOrderAssetUrl: vi.fn(),
}));

vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl,
  openOrderAssetUrl,
  requiresOrderAssetGateway: (url) => String(url).startsWith("supabase://") || String(url).startsWith("r2://") || String(url).includes("/storage/v1/object/"),
}));

vi.mock("../utils/uploadOrderAsset", () => ({
  getStoragePathFromPublicUrl: vi.fn(),
}));

import { clearSecureUrlCache, prefetchSecureImage, useSecureFileUrl } from "../hooks/useSecureFileUrl";

describe("secure file URL cache", () => {
  beforeEach(() => {
    clearSecureUrlCache();
    resolveOrderAssetUrl.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-29T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("evicts a signed URL before the server TTL and resolves it again", async () => {
    const assetRef = "supabase://order-docs/orders/order-1/files/art.pdf";
    resolveOrderAssetUrl
      .mockResolvedValueOnce("https://signed.example.com/first")
      .mockResolvedValueOnce("https://signed.example.com/second");

    const { result } = renderHook(() => useSecureFileUrl(assetRef));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.resolvedUrl).toBe("https://signed.example.com/first");
    // The link lasts ten minutes: the next one is asked for before they are over.
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000 - 1); });

    expect(resolveOrderAssetUrl).toHaveBeenCalledTimes(2);
    expect(result.current.resolvedUrl).toBe("https://signed.example.com/second");
  });

  it("does not send an external URL to the asset resolver", async () => {
    const { result } = renderHook(() => useSecureFileUrl("https://example.com/untrusted.pdf"));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(resolveOrderAssetUrl).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ resolvedUrl: null, error: "Archivo no reconocido" });
  });

  it("reuses a managed URL until explicit retry, then resolves a fresh signed URL", async () => {
    vi.useRealTimers();
    const assetRef = "supabase://order-docs/orders/order-1/files/design.pdf";
    resolveOrderAssetUrl
      .mockResolvedValueOnce("https://signed.example.com/first")
      .mockResolvedValueOnce("https://signed.example.com/second");
    const { result } = renderHook(() => useSecureFileUrl(assetRef));

    await waitFor(() => expect(result.current.resolvedUrl).toBe("https://signed.example.com/first"));
    expect(resolveOrderAssetUrl).toHaveBeenCalledTimes(1);
    act(() => { result.current.refresh(); });
    await waitFor(() => expect(result.current.resolvedUrl).toBe("https://signed.example.com/second"));
    expect(resolveOrderAssetUrl).toHaveBeenCalledTimes(2);
  });

  it("opens a prefetched image without asking for its link again, and survives a prefetch that failed", async () => {
    vi.useRealTimers();
    const assetRef = "supabase://order-previews/orders/order-1/preview/voucher.png";
    resolveOrderAssetUrl.mockRejectedValueOnce(new Error("offline")).mockResolvedValue("https://signed.example.com/voucher.webp");
    await expect(prefetchSecureImage(assetRef)).resolves.toBeUndefined();
    await prefetchSecureImage(assetRef);
    await prefetchSecureImage(assetRef);
    await prefetchSecureImage(null);
    expect(resolveOrderAssetUrl).toHaveBeenCalledTimes(2);

    const { result } = renderHook(() => useSecureFileUrl(assetRef, { variant: "preview", download: false }));
    await waitFor(() => expect(result.current.resolvedUrl).toBe("https://signed.example.com/voucher.webp"));
    expect(resolveOrderAssetUrl).toHaveBeenCalledTimes(2);
  });

  it("keeps preview URL resolution separate from the original asset URL", async () => {
    vi.useRealTimers();
    const assetRef = "r2://order-files/orders/order-1/files/design.tiff";
    resolveOrderAssetUrl.mockResolvedValue("https://signed.example.com/preview.webp");
    const { result } = renderHook(() => useSecureFileUrl(assetRef, { variant: "preview" }));

    await waitFor(() => expect(result.current.resolvedUrl).toBe("https://signed.example.com/preview.webp"));

    expect(resolveOrderAssetUrl).toHaveBeenCalledWith(assetRef, {
      expiresIn: 600,
      download: false,
      variant: "preview",
    });
  });
});
