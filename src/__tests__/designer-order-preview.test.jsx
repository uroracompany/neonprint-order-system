import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { OrderDetailModal } from "../pages/page-designer.jsx";
import { ORDER_STATUS } from "../utils/constants";
import { supabase } from "../../supabaseClient";

const { resolveOrderAssetUrl } = vi.hoisted(() => ({ resolveOrderAssetUrl: vi.fn() }));
const testDirectory = dirname(fileURLToPath(import.meta.url));
const designerStyles = readFileSync(resolve(testDirectory, "../css-components/page-designer.css"), "utf8");

vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl,
  openOrderAssetUrl: vi.fn(),
  requiresOrderAssetGateway: (url) => String(url).startsWith("supabase://") || String(url).startsWith("r2://") || String(url).includes("/storage/v1/object/"),
}));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: vi.fn((table) => {
      if (!["materials", "production_terminations"].includes(table)) {
        throw new Error(`Unexpected Supabase table in designer preview test: ${table}`);
      }
      const result = { data: [], error: null };
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        not: vi.fn(() => query),
        order: vi.fn(() => query),
        single: vi.fn(() => Promise.resolve({ data: null, error: null })),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return query;
    }),
    rpc: vi.fn(() => Promise.resolve({ data: [], error: null })),
    channel: vi.fn(() => {
      const channel = { on: vi.fn(() => channel), subscribe: vi.fn(() => channel) };
      return channel;
    }),
    removeChannel: vi.fn(),
  },
}));

vi.mock("../components/orders/OrderTrackingLink", () => ({ default: () => null }));

const baseOrder = {
  id: "57aacf7a-0e05-4dd0-9f97-77911fd03bd9",
  created_at: "2026-08-29T10:00:00.000Z",
  updated_at: "2026-08-29T10:00:00.000Z",
  status: ORDER_STATUS.IN_DESIGN,
  client_name: "Cliente de prueba",
  client_contact: "8090000000",
  description: "Orden de prueba",
  material: "Vinilo",
  order_type: "normal",
  seller_name: "Vendedor de prueba",
  order_file_url: null,
};

const renderModal = (order) => render(
  <OrderDetailModal
    onClose={() => {}}
    order={order}
    designerFiles={[]}
    designerPreview={order.preview_image}
    onRefresh={() => Promise.resolve()}
    onSendToQuotation={() => {}}
    quotationSending={false}
  />
);

describe("Designer OrderDetailModal preview", () => {
  beforeEach(() => {
    resolveOrderAssetUrl.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders a persisted Supabase preview using its resolved temporary URL", async () => {
    resolveOrderAssetUrl.mockResolvedValue("https://signed.example.com/orders/order-1/preview.webp");

    renderModal({
      ...baseOrder,
      preview_image: "supabase://order-previews/orders/57aacf7a-0e05-4dd0-9f97-77911fd03bd9/preview/preview.webp",
    });

    const preview = await screen.findByAltText("Voucher de la orden");
    expect(preview).toHaveAttribute("src", "https://signed.example.com/orders/order-1/preview.webp");
    expect(resolveOrderAssetUrl).toHaveBeenCalledWith("supabase://order-previews/orders/57aacf7a-0e05-4dd0-9f97-77911fd03bd9/preview/preview.webp");
  });

  it("opens a persisted order voucher in the asset review drawer", async () => {
    const user = userEvent.setup();
    resolveOrderAssetUrl.mockResolvedValue("https://signed.example.com/orders/order-1/preview.webp");

    renderModal({
      ...baseOrder,
      preview_image: "supabase://order-previews/orders/57aacf7a-0e05-4dd0-9f97-77911fd03bd9/preview/preview.webp",
    });

    const preview = await screen.findByAltText("Voucher de la orden");
    fireEvent.load(preview);
    await user.click(screen.getByRole("button", { name: "Revisar voucher de la orden" }));
    expect(await screen.findByAltText("Vista previa de Voucher de la orden")).toHaveAttribute(
      "src",
      "https://signed.example.com/orders/order-1/preview.webp",
    );
  });

  it("does not let a stale preview resolution overwrite the next order", async () => {
    let resolveFirst;
    let resolveSecond;
    resolveOrderAssetUrl
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));

    const { rerender } = renderModal({
      ...baseOrder,
      preview_image: "supabase://order-previews/orders/57aacf7a-0e05-4dd0-9f97-77911fd03bd9/preview/first.webp",
    });

    await waitFor(() => expect(resolveOrderAssetUrl).toHaveBeenCalledTimes(1));
    rerender(
      <OrderDetailModal
        onClose={() => {}}
        order={{
          ...baseOrder,
          id: "4566d1bf-5273-4cf5-a72e-8f902d4df4c0",
          preview_image: "supabase://order-previews/orders/4566d1bf-5273-4cf5-a72e-8f902d4df4c0/preview/second.webp",
        }}
        designerFiles={[]}
        designerPreview="supabase://order-previews/orders/4566d1bf-5273-4cf5-a72e-8f902d4df4c0/preview/second.webp"
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        quotationSending={false}
      />
    );

    await waitFor(() => expect(resolveOrderAssetUrl).toHaveBeenCalledTimes(2));
    resolveSecond("https://signed.example.com/orders/order-2/preview.webp");
    expect(await screen.findByAltText("Voucher de la orden")).toHaveAttribute("src", "https://signed.example.com/orders/order-2/preview.webp");

    resolveFirst("https://signed.example.com/orders/order-1/preview.webp");
    await waitFor(() => expect(screen.getByAltText("Voucher de la orden")).toHaveAttribute("src", "https://signed.example.com/orders/order-2/preview.webp"));
  });

  it("keeps the image skeleton until the voucher image loads, without loading copy", async () => {
    let resolvePreview;
    resolveOrderAssetUrl.mockImplementation(() => new Promise((resolve) => { resolvePreview = resolve; }));

    renderModal({
      ...baseOrder,
      preview_image: "supabase://order-previews/orders/57aacf7a-0e05-4dd0-9f97-77911fd03bd9/preview/pending.webp",
    });

    await waitFor(() => expect(resolveOrderAssetUrl).toHaveBeenCalledOnce());
    expect(document.querySelector(".pd-preview-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(document.querySelector(".pd-preview-skeleton .pd-skeleton-shape")).toBeInTheDocument();
    expect(screen.getByText("Cargando voucher...", { selector: '[role="status"]' })).toHaveAttribute("aria-live", "polite");
    expect(screen.getAllByText("Cargando voucher...", { selector: '[role="status"]' })).toHaveLength(1);
    expect(screen.queryByText("Cargando imagen...")).not.toBeInTheDocument();
    expect(document.querySelector(".pd-preview-empty svg")).not.toBeInTheDocument();

    resolvePreview("https://signed.example.com/orders/order-1/pending.webp");
    const preview = await screen.findByAltText("Voucher de la orden");
    expect(preview).toHaveClass("is-loading");
    expect(document.querySelector(".pd-preview-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Cargando voucher...", { selector: '[role="status"]' })).toHaveAttribute("aria-live", "polite");
    expect(screen.getAllByText("Cargando voucher...", { selector: '[role="status"]' })).toHaveLength(1);
    expect(document.querySelector(".pd-preview-loading")).not.toBeInTheDocument();
    expect(screen.queryByText("Cargando imagen...")).not.toBeInTheDocument();

    fireEvent.load(preview);
    await waitFor(() => expect(preview).not.toHaveClass("is-loading"));
    expect(document.querySelector(".pd-preview-skeleton")).not.toBeInTheDocument();
    expect(preview).toBeVisible();
    expect(screen.getByRole("button", { name: "Revisar voucher de la orden" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Cambiar voucher de la orden" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Eliminar voucher de la orden" })).toBeInTheDocument();
  });

  it("keeps the preview error alert instead of showing the loading skeleton", async () => {
    resolveOrderAssetUrl.mockRejectedValue(new Error("No se pudo resolver el voucher."));

    renderModal({
      ...baseOrder,
      preview_image: "supabase://order-previews/orders/57aacf7a-0e05-4dd0-9f97-77911fd03bd9/preview/error.webp",
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo resolver el voucher.");
    expect(document.querySelector(".pd-preview-skeleton")).not.toBeInTheDocument();
  });

  it("sizes the voucher skeleton as an image and uses the shared reduced-motion shimmer rule", () => {
    expect(designerStyles).toMatch(/\.designer-order-detail-drawer \.pd-preview-skeleton\s*\{[^}]*width:\s*100%;/s);
    expect(designerStyles).toMatch(/\.designer-order-detail-drawer \.pd-preview-skeleton \.pd-skeleton-shape\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*180px;[^}]*max-height:\s*420px;[^}]*aspect-ratio:\s*4\s*\/\s*3;/s);
    expect(designerStyles).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.pd-skeleton-shape[\s\S]*?animation:\s*none/s);
  });

  it.each([
    [false, "smooth"],
    [true, "auto"],
  ])("scrolls and focuses the design files section with reduced motion=%s", async (reducedMotion, behavior) => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: reducedMotion })),
    });

    renderModal(baseOrder);
    const designFilesCard = document.querySelector(".designer-order-modal__design-files-card");

    await user.click(screen.getByRole("button", { name: "Subir archivos" }));

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior, block: "start" });
    expect(designFilesCard).toHaveFocus();
  });

  it.each([
    [false, "smooth"],
    [true, "auto"],
  ])("auto-scrolls to design files on card Files navigation with reduced motion=%s", async (reducedMotion, behavior) => {
    const scrollIntoView = vi.fn();
    const onDesignFilesNavigationConsumed = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: reducedMotion })),
    });

    render(
      <OrderDetailModal
        onClose={() => {}}
        order={baseOrder}
        designerFiles={[]}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        focusDesignFilesOnOpen
        onDesignFilesNavigationConsumed={onDesignFilesNavigationConsumed}
      />,
    );

    const designFilesCard = document.querySelector(".designer-order-modal__design-files-card");
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ behavior, block: "start" }));
    expect(designFilesCard).toHaveFocus();
    expect(onDesignFilesNavigationConsumed).toHaveBeenCalledOnce();
  });

  it("does not auto-scroll when the drawer opens without a Files navigation intent", async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });

    renderModal(baseOrder);
    await waitFor(() => expect(screen.getByRole("button", { name: "Subir archivos" })).toBeInTheDocument());

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("returns from the rendered order detail through the drawer close control", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <OrderDetailModal
        onClose={onClose}
        order={baseOrder}
        designerFiles={[]}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
      />,
    );

    expect(screen.queryByRole("button", { name: "Volver a órdenes" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cerrar modal" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("reuses the page production catalog instead of querying it again", async () => {
    const loadProductionCatalogs = vi.fn().mockResolvedValue(true);

    render(
      <OrderDetailModal
        onClose={() => {}}
        order={baseOrder}
        designerFiles={[]}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        quotationSending={false}
        productionCatalog={{ materials: {}, terminations: {} }}
        loadProductionCatalogs={loadProductionCatalogs}
      />,
    );

    await waitFor(() => expect(loadProductionCatalogs).toHaveBeenCalledTimes(1));
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
