import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { useSecureFileUrl } = vi.hoisted(() => ({ useSecureFileUrl: vi.fn() }));

vi.mock("../hooks/useSecureFileUrl", () => ({
  useSecureFileUrl,
  resolveBatchSecureUrls: vi.fn(),
  getSecureUrlRefreshDelay: () => 570_000,
}));

import { SecureImageLink } from "../components/ui/SecureImage";

describe("SecureImageLink", () => {
  it("renders a real loading indicator instead of an undefined icon", () => {
    useSecureFileUrl.mockReturnValue({ loading: true, resolvedUrl: null, error: null, openInNewTab: vi.fn() });

    render(<SecureImageLink url="supabase://order-previews/orders/order-1/preview/a.webp">Abrir</SecureImageLink>);

    const loadingMessage = screen.getByText("Cargando...");
    expect(loadingMessage).toBeInTheDocument();
    expect(loadingMessage.parentElement?.tagName).toBe("SPAN");
  });

  it("renders a supplied loading fallback without changing the default loading indicator", () => {
    useSecureFileUrl.mockReturnValue({ loading: true, resolvedUrl: null, error: null, openInNewTab: vi.fn() });

    render(
      <SecureImageLink
        url="supabase://order-previews/orders/order-1/preview/a.webp"
        loadingFallback={<div role="status" aria-busy="true" aria-label="Cargando voucher">Voucher skeleton</div>}
      >
        Abrir
      </SecureImageLink>,
    );

    expect(screen.getByRole("status", { name: "Cargando voucher" })).toHaveTextContent("Voucher skeleton");
    expect(screen.queryByText("Cargando...")).not.toBeInTheDocument();
  });

  it("passes only the resolved signed URL to render-prop previews", () => {
    const signedUrl = "https://signed.example.com/preview.webp";
    useSecureFileUrl.mockReturnValue({ loading: false, resolvedUrl: signedUrl, error: null, openInNewTab: vi.fn() });

    render(
      <SecureImageLink url="supabase://order-previews/orders/order-1/preview/a.webp">
        {(resolvedUrl) => <img src={resolvedUrl} alt="Vista segura" />}
      </SecureImageLink>,
    );

    expect(screen.getByAltText("Vista segura")).toHaveAttribute("src", signedUrl);
    expect(screen.getByRole("link")).toHaveAttribute("href", signedUrl);
  });
});
