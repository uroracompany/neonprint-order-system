import { beforeEach, describe, expect, it, vi } from "vitest";

const { adminApiFetch } = vi.hoisted(() => ({ adminApiFetch: vi.fn() }));

vi.mock("../utils/adminApi", () => ({ adminApiFetch }));

import {
  openOrderAssetUrl,
  requiresOrderAssetGateway,
  resolveOrderAssetUrl,
} from "../utils/fileAccess";

describe("file access", () => {
  beforeEach(() => {
    adminApiFetch.mockReset();
  });

  it("classifies only managed asset references for gateway resolution", () => {
    expect(requiresOrderAssetGateway("supabase://order-previews/orders/order-1/preview/image.webp")).toBe(true);
    expect(requiresOrderAssetGateway("r2://order-docs/orders/order-1/files/arte.pdf")).toBe(true);
    expect(requiresOrderAssetGateway("https://project.supabase.co/storage/v1/object/sign/order-docs/file.pdf")).toBe(true);
    expect(requiresOrderAssetGateway("https://example.com/file.pdf")).toBe(false);
  });

  it("asks the gateway for a download URL when downloading a managed asset", async () => {
    adminApiFetch.mockResolvedValue({ response: { ok: true }, result: { url: "https://signed.example.com/file.pdf" } });

    await expect(resolveOrderAssetUrl("supabase://order-docs/orders/order-1/files/arte.pdf", { download: true })).resolves.toBe("https://signed.example.com/file.pdf");

    expect(adminApiFetch).toHaveBeenCalledWith("/api/files", expect.objectContaining({
      action: "resolve-download",
      assetRef: "supabase://order-docs/orders/order-1/files/arte.pdf",
      download: true,
    }));
  });

  it("requests only the preview variant when preparing a managed preview", async () => {
    adminApiFetch.mockResolvedValue({ response: { ok: true }, result: { url: "https://signed.example.com/preview.webp" } });

    await expect(resolveOrderAssetUrl("r2://order-files/orders/order-1/files/design.tiff", { variant: "preview" }))
      .resolves.toBe("https://signed.example.com/preview.webp");

    expect(adminApiFetch).toHaveBeenCalledWith("/api/files", expect.objectContaining({
      action: "resolve-download",
      assetRef: "r2://order-files/orders/order-1/files/design.tiff",
      variant: "preview",
    }));
  });

  const REF = "supabase://order-docs/orders/order-1/files/arte.pdf";
  const SIGNED = "https://signed.example.com/file.pdf";
  const reserveTab = () => {
    const destination = { opener: "parent", location: { assign: vi.fn() }, close: vi.fn() };
    return { destination, open: vi.spyOn(window, "open").mockReturnValue(destination) };
  };

  it("downloads without opening a tab, with the name that was asked for", async () => {
    const { open } = reserveTab();
    adminApiFetch.mockResolvedValue({ response: { ok: true }, result: { url: SIGNED } });

    await openOrderAssetUrl({ url: REF, fileName: "F-1001 arte.pdf", download: true });

    expect(adminApiFetch.mock.calls[0][1]).toMatchObject({ download: true, downloadName: "F-1001 arte.pdf" });
    expect(open).not.toHaveBeenCalled();
    expect(document.querySelector("iframe[hidden]").src).toBe(SIGNED);
    document.querySelector("iframe").remove();
    open.mockRestore();
  });

  it("says why a download could not be prepared", async () => {
    adminApiFetch.mockResolvedValue({ response: { ok: false }, result: { error: "No autorizado" } });
    await expect(openOrderAssetUrl({ url: REF, fileName: "arte.pdf", download: true })).rejects.toThrow("No autorizado");
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("reserves the tab before resolving a file to look at, and closes it if that fails", async () => {
    const { destination, open } = reserveTab();
    adminApiFetch.mockResolvedValueOnce({ response: { ok: true }, result: { url: SIGNED } });
    await openOrderAssetUrl({ url: REF });
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(destination.opener).toBeNull();
    expect(destination.location.assign).toHaveBeenCalledWith(SIGNED);

    adminApiFetch.mockResolvedValueOnce({ response: { ok: false }, result: { error: "No autorizado" } });
    await expect(openOrderAssetUrl({ url: REF })).rejects.toThrow("No autorizado");
    expect(destination.close).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });
});
