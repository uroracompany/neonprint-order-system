import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrderVoucherPreview from "../components/orders/OrderVoucherPreview";
import { clearSecureUrlCache } from "../hooks/useSecureFileUrl";

const fileAccessMocks = vi.hoisted(() => ({ resolveOrderAssetUrl: vi.fn() }));

vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl: fileAccessMocks.resolveOrderAssetUrl,
  openOrderAssetUrl: vi.fn(),
  requiresOrderAssetGateway: (url) => String(url || "").startsWith("supabase://") || String(url || "").startsWith("r2://"),
}));

const REFERENCE = "supabase://order-previews/orders/voucher.webp";
const order = { id: "order-1", preview_image: REFERENCE };
const viewer = () => document.querySelector(".designer-asset-review-drawer.is-centered");

const renderVoucher = async (props = {}) => {
  fileAccessMocks.resolveOrderAssetUrl.mockResolvedValue("https://signed.example.com/voucher.webp");
  const view = render(<OrderVoucherPreview order={order} {...props} />);
  fireEvent.load(await screen.findByAltText("Voucher de la orden"));
  return view;
};

describe("OrderVoucherPreview", () => {
  beforeEach(() => {
    clearSecureUrlCache();
    fileAccessMocks.resolveOrderAssetUrl.mockReset();
  });
  afterEach(cleanup);

  it("pide la variante liviana (preview) y muestra el voucher completo en la tarjeta", async () => {
    await renderVoucher();

    expect(fileAccessMocks.resolveOrderAssetUrl).toHaveBeenCalledWith(
      REFERENCE,
      expect.objectContaining({ variant: "preview", download: false }),
    );
    expect(screen.getByRole("region", { name: "Voucher de la orden" })).toBeInTheDocument();
    expect(screen.getByAltText("Voucher de la orden")).toHaveAttribute("src", "https://signed.example.com/voucher.webp");
  });

  it("muestra un esqueleto accesible mientras carga y no ofrece abrir el visor todavía", async () => {
    fileAccessMocks.resolveOrderAssetUrl.mockResolvedValue("https://signed.example.com/voucher.webp");
    render(<OrderVoucherPreview order={order} />);

    expect(screen.getByRole("status", { name: "Cargando voucher de la orden..." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver voucher en grande" })).not.toBeInTheDocument();
    await screen.findByAltText("Voucher de la orden");
  });

  it("recurre al archivo original solo si la variante preview falla", async () => {
    fileAccessMocks.resolveOrderAssetUrl
      .mockRejectedValueOnce(new Error("preview unavailable"))
      .mockResolvedValue("https://signed.example.com/original.png");
    render(<OrderVoucherPreview order={order} />);

    expect(await screen.findByAltText("Voucher de la orden")).toHaveAttribute("src", "https://signed.example.com/original.png");
    expect(fileAccessMocks.resolveOrderAssetUrl).toHaveBeenLastCalledWith(REFERENCE, expect.objectContaining({ variant: "original" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("muestra un error accesible si tampoco carga el original", async () => {
    fileAccessMocks.resolveOrderAssetUrl.mockRejectedValue(new Error("down"));
    render(<OrderVoucherPreview order={order} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el voucher de la orden.");
  });

  it("abre el visor centrado al hacer clic en la imagen, sin pedir otra URL", async () => {
    await renderVoucher();
    const calls = fileAccessMocks.resolveOrderAssetUrl.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Ver voucher en grande" }));

    await waitFor(() => expect(viewer()).toBeInTheDocument());
    expect(viewer().querySelector("img")).toHaveAttribute("src", "https://signed.example.com/voucher.webp");
    expect(fileAccessMocks.resolveOrderAssetUrl.mock.calls.length).toBe(calls);
  });

  it("abre el mismo visor con el botón Ver completo y Esc lo cierra", async () => {
    await renderVoucher();

    fireEvent.click(screen.getByRole("button", { name: /Ver completo/ }));
    await waitFor(() => expect(viewer()).toBeInTheDocument());

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(viewer()).not.toBeInTheDocument());
    expect(screen.getByRole("region", { name: "Voucher de la orden" })).toBeInTheDocument();
  });

  it("sin voucher muestra el mensaje vacío y ningún botón de visor", () => {
    render(<OrderVoucherPreview order={{ id: "order-2", preview_image: "" }} />);

    expect(screen.getByRole("region", { name: "Voucher de la orden" })).toHaveTextContent("No hay voucher de la orden cargado.");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
