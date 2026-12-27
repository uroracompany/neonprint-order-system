import { useEffect, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DesignerAssetReviewDrawer from "../components/designer/DesignerAssetReviewDrawer";
import { getDesignerPreviewKind } from "../components/designer/designerAssetPreviewUtils";
import * as secureFileUrlHook from "../hooks/useSecureFileUrl";

// A real resolution is asynchronous: it reports loading after each variant change and then fails.
// The drawer relies on that transition to leave its Preview->original fallback state.
function mockFailingResolution(openInNewTab) {
  vi.spyOn(secureFileUrlHook, "useSecureFileUrl").mockImplementation((_url, { variant } = {}) => {
    const [state, setState] = useState({ loading: true, error: null });
    useEffect(() => {
      setState({ loading: true, error: null });
      const timer = setTimeout(() => setState({ loading: false, error: new Error("Preview unavailable") }), 10);
      return () => clearTimeout(timer);
    }, [variant]);
    return { resolvedUrl: null, ...state, refresh: vi.fn(), openInNewTab };
  });
}

describe("Designer asset review drawer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("recognizes TIFF and HEIC design files for server-generated raster previews", () => {
    expect(getDesignerPreviewKind({ name: "large.tiff", type: "image/tiff" })).toBe("image");
    expect(getDesignerPreviewKind({ name: "photo.heic", type: "image/heic" })).toBe("image");
  });

  it("opens the full image viewer and keeps loading until the image is loaded", async () => {
    render(
      <DesignerAssetReviewDrawer
        asset={{ url: "https://cdn.example.test/design.png", name: "design.png", type: "image/png" }}
        onClose={() => {}}
      />,
    );
    const image = await screen.findByAltText("Vista previa de design.png");
    expect(screen.getByRole("status")).toHaveTextContent("Cargando vista previa");
    fireEvent.load(image);
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(image).toHaveClass("is-ready");
    fireEvent.error(image);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo cargar este archivo");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Cargando vista previa");
  });

  it("stays loaded when the link is reviewed again, as with an image that the browser already had", () => {
    const secure = { resolvedUrl: "https://cdn.example.test/x.webp", loading: false, error: null, refresh: vi.fn(), openInNewTab: vi.fn() };
    const spy = vi.spyOn(secureFileUrlHook, "useSecureFileUrl").mockReturnValue(secure);
    const asset = { url: "r2://order-docs/orders/o1/x.png", name: "x.png", type: "image/png" };
    const { rerender } = render(<DesignerAssetReviewDrawer asset={asset} centered onClose={() => {}} />);
    fireEvent.load(screen.getByAltText("Vista previa de x.png"));
    spy.mockReturnValue({ ...secure, error: undefined });
    rerender(<DesignerAssetReviewDrawer asset={asset} centered onClose={() => {}} />);
    expect(screen.getByAltText("Vista previa de x.png")).toHaveClass("is-ready");
  });

  describe("centered voucher with an already-resolved URL", () => {
    const voucher = (extra = {}) => ({
      url: "r2://order-previews/orders/o1/voucher.png", name: "Voucher de la orden", type: "image", variant: "preview",
      centered: true, width: 800, height: 600, resolvedUrl: "https://cdn.example.test/voucher.webp?sig=thumb", ...extra,
    });

    it("shows the thumbnail URL straight away without asking the gateway for another one", () => {
      const spy = vi.spyOn(secureFileUrlHook, "useSecureFileUrl").mockReturnValue({ resolvedUrl: null, loading: false, error: null, refresh: vi.fn(), openInNewTab: vi.fn() });
      render(<DesignerAssetReviewDrawer asset={voucher()} centered onClose={() => {}} />);

      expect(screen.getByAltText("Vista previa de Voucher de la orden")).toHaveAttribute("src", "https://cdn.example.test/voucher.webp?sig=thumb");
      // The hook is disabled (null URL): no second signed URL, so the browser reuses the image it already has.
      expect(spy.mock.calls.every(([url]) => url === null)).toBe(true);
    });

    it("falls back to resolving a fresh URL when the handed-over one fails (expired)", async () => {
      const spy = vi.spyOn(secureFileUrlHook, "useSecureFileUrl").mockImplementation((url) => ({
        resolvedUrl: url ? "https://cdn.example.test/voucher.webp?sig=fresh" : null, loading: false, error: null, refresh: vi.fn(), openInNewTab: vi.fn(),
      }));
      render(<DesignerAssetReviewDrawer asset={voucher()} centered onClose={() => {}} />);

      fireEvent.error(screen.getByAltText("Vista previa de Voucher de la orden"));

      await waitFor(() => expect(screen.getByAltText("Vista previa de Voucher de la orden")).toHaveAttribute("src", "https://cdn.example.test/voucher.webp?sig=fresh"));
      expect(spy.mock.calls.some(([url]) => url === "r2://order-previews/orders/o1/voucher.png")).toBe(true);
    });

    it("keeps resolving through the gateway when no URL is handed over (file previews)", () => {
      const spy = vi.spyOn(secureFileUrlHook, "useSecureFileUrl").mockReturnValue({ resolvedUrl: "https://cdn.example.test/x.webp", loading: false, error: null, refresh: vi.fn(), openInNewTab: vi.fn() });
      render(<DesignerAssetReviewDrawer asset={voucher({ resolvedUrl: undefined })} centered onClose={() => {}} />);

      expect(spy.mock.calls[0][0]).toBe("r2://order-previews/orders/o1/voucher.png");
    });
  });

  it("keeps the gateway-only original action available when managed preview resolution fails", async () => {
    const openInNewTab = vi.fn().mockResolvedValue(undefined);
    mockFailingResolution(openInNewTab);
    const windowOpen = vi.spyOn(window, "open").mockReturnValue(null);

    render(
      <DesignerAssetReviewDrawer
        asset={{ url: "https://supabase.example/storage/v1/object/sign/order-docs/design.png", name: "design.png", type: "image/png" }}
        onClose={() => {}}
      />,
    );

    await screen.findByText("No se pudo cargar este archivo.");
    fireEvent.click(screen.getByRole("button", { name: "Abrir original" }));

    expect(openInNewTab).toHaveBeenCalledWith("design.png");
    expect(windowOpen).not.toHaveBeenCalled();
  });

  it("keeps the gateway-only original action available when managed PDF preview resolution fails", async () => {
    const openInNewTab = vi.fn().mockResolvedValue(undefined);
    mockFailingResolution(openInNewTab);
    const windowOpen = vi.spyOn(window, "open").mockReturnValue(null);

    render(
      <DesignerAssetReviewDrawer
        asset={{ url: "https://supabase.example/storage/v1/object/sign/order-docs/design.pdf", name: "design.pdf", type: "application/pdf" }}
        onClose={() => {}}
      />,
    );

    await screen.findByText("No se pudo cargar este archivo.");
    fireEvent.click(screen.getByRole("button", { name: "Abrir original" }));

    expect(openInNewTab).toHaveBeenCalledWith("design.pdf");
    expect(windowOpen).not.toHaveBeenCalled();
  });
});
