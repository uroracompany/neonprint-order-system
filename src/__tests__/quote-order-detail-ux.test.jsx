/* global process */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteOrderDetailModal } from "../pages/page-quote";
import { clearSecureUrlCache } from "../hooks/useSecureFileUrl";
import { getPaymentStatusLabel, PAYMENT_COLORS, PAYMENT_STATUS } from "../utils/constants";

const fileAccessMocks = vi.hoisted(() => ({
  resolveOrderAssetUrl: vi.fn(),
  openOrderAssetUrl: vi.fn(),
}));

const uploadAssetMocks = vi.hoisted(() => ({
  createSignedOrderAssetUrlFromStoredUrl: vi.fn(),
}));

vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl: fileAccessMocks.resolveOrderAssetUrl,
  openOrderAssetUrl: fileAccessMocks.openOrderAssetUrl,
  requiresOrderAssetGateway: (url) => String(url || "").startsWith("supabase://") || String(url || "").startsWith("r2://"),
}));

vi.mock("../utils/uploadOrderAsset", async (importOriginal) => ({
  ...await importOriginal(),
  createSignedOrderAssetUrlFromStoredUrl: uploadAssetMocks.createSignedOrderAssetUrlFromStoredUrl,
}));

const baseOrder = {
  id: "00000000-0000-0000-0000-000000000001",
  created_at: "2026-10-20T12:00:00.000Z",
  status: "in_Quote",
  payment_status: "Pending_Payment",
  order_design_type: "EXTERNAL_DESING",
  client_name: "Cliente de prueba",
  order_file_url: JSON.stringify(["supabase://order-docs/orders/file-cliente.pdf"]),
  reference_images: ["supabase://order-previews/orders/referencia.webp"],
  preview_image: "supabase://order-previews/orders/orden-trabajo.webp",
  order_production_files: [{
    id: "production-file-1",
    design_asset_role: "client_source",
    url: "supabase://order-docs/orders/produccion.pdf",
    production_area_code: "digital",
    material_names: ["Vinil"],
    termination_name: "Corte",
  }],
};
const eligibleProductionPartialOrder = {
  ...baseOrder,
  status: "in_Production",
  payment_status: PAYMENT_STATUS.PARTIAL,
  quote_id: "cashier-1",
  production_authorized_at: "2026-11-02T12:00:00.000Z",
  production_authorized_by: "cashier-2",
};

const renderDetail = (orderOverrides = {}, props = {}) => render(
  <QuoteOrderDetailModal
    open
    onClose={vi.fn()}
    order={{ ...baseOrder, ...orderOverrides }}
    onOpenPayment={vi.fn()}
    onOpenReturnModal={vi.fn()}
    {...props}
  />,
);

const quoteCss = readFileSync(resolve(process.cwd(), "src/css-components/page-quote.css"), "utf8");

describe("experiencia del detalle de Caja", () => {
  beforeEach(() => {
    clearSecureUrlCache();
    fileAccessMocks.resolveOrderAssetUrl.mockReset().mockImplementation(() => new Promise(() => {}));
    fileAccessMocks.openOrderAssetUrl.mockReset().mockResolvedValue(undefined);
    uploadAssetMocks.createSignedOrderAssetUrlFromStoredUrl.mockReset();
  });

  it("opens as an accessible right drawer and animates closed before dismissing", async () => {
    const onClose = vi.fn();
    renderDetail({}, { onClose });

    const drawer = screen.getByRole("dialog", { name: "Orden #00000000" });
    expect(drawer).toHaveAttribute("aria-modal", "true");
    expect(drawer).toHaveClass("pq-order-detail-drawer");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    expect(drawer).toHaveClass("is-closing");
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce(), { timeout: 1000 });

    expect(quoteCss).toMatch(/\.pq-order-detail-drawer-overlay\s*\{[^}]*justify-content:\s*flex-end/s);
    expect(quoteCss).toMatch(/\.pq-order-detail-drawer\.is-closing\s*\{[^}]*animation:\s*pq-order-drawer-out/s);
  });

  it("closes the right drawer with Escape", async () => {
    const onClose = vi.fn();
    renderDetail({}, { onClose });

    fireEvent.keyDown(screen.getByRole("dialog", { name: "Orden #00000000" }), { key: "Escape" });

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce(), { timeout: 1000 });
  });

  it("focuses the drawer, isolates the background, traps Tab, and restores focus", async () => {
    const onClose = vi.fn();
    const order = { ...baseOrder };
    const DrawerHost = () => {
      const [open, setOpen] = useState(false);
      return (
      <div className="pq-root">
        <main className="pq-main"><button type="button" onClick={() => setOpen(true)}>Abrir detalle</button></main>
        <QuoteOrderDetailModal open={open} onClose={() => { onClose(); setOpen(false); }} order={order} onOpenPayment={vi.fn()} onOpenReturnModal={vi.fn()} />
      </div>
      );
    };
    render(<DrawerHost />);
    const trigger = screen.getByRole("button", { name: "Abrir detalle" });
    await userEvent.setup().click(trigger);

    const drawer = screen.getByRole("dialog", { name: "Orden #00000000" });
    const background = document.querySelector(".pq-root > .pq-main");
    const focusable = drawer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
    expect(drawer).toHaveFocus();
    expect(background).toHaveAttribute("aria-hidden", "true");
    expect(background.inert).toBe(true);
    expect(focusable.length).toBeGreaterThan(1);

    focusable[0].focus();
    fireEvent.keyDown(focusable[0], { key: "Tab", shiftKey: true });
    expect(focusable[focusable.length - 1]).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce(), { timeout: 1000 });
    expect(background).not.toHaveAttribute("aria-hidden");
    expect(background.inert).toBe(false);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it.each([
    [PAYMENT_STATUS.PENDING],
    [PAYMENT_STATUS.PAID],
    [PAYMENT_STATUS.PARTIAL],
    [PAYMENT_STATUS.CREDIT],
  ])("muestra estado, pago, fecha y código en la cabecera para %s", (status) => {
    renderDetail({ payment_status: status, invoice_number: " FAC-3393993 " });

    const header = document.querySelector(".pq-order-detail-header-summary");
    expect(header).toBeInTheDocument();
    expect(within(header).getByText("FAC-3393993")).toHaveClass("pq-order-detail-invoice-code");
    expect(within(header).getByText("FAC-3393993")).not.toHaveClass("pq-order-detail-invoice-code--empty");
    expect(quoteCss).toMatch(/\.pq-root \.pq-order-detail-invoice-code\s*\{[^}]*background:\s*#dbeafe[^}]*color:\s*#1d4ed8/s);
    expect(within(header).getByText(getPaymentStatusLabel(status))).toBeInTheDocument();
    expect(header).toHaveTextContent("20 oct 2026");
    expect(document.querySelector(".pq-flow-summary")).not.toBeInTheDocument();
  });

  it("muestra un valor neutral cuando el código o el estado no están disponibles", () => {
    renderDetail({ invoice_number: null, payment_status: "status_future" });

    const header = document.querySelector(".pq-order-detail-header-summary");
    expect(within(header).getByText("Sin registrar")).toHaveClass("pq-order-detail-invoice-code--empty");
    expect(within(header).getByText("Estado de pago no disponible")).toBeInTheDocument();
  });

  it("muestra el badge de atraso y la fecha roja solo en el detalle", () => {
    renderDetail({ delivery_date: "2020-01-01" });

    const header = document.querySelector(".pq-order-detail-header-summary");
    expect(header.querySelector(".np-overdue-badge")).toHaveTextContent("Atrasada");

    const deliveryRow = screen.getByText("Fecha de entrega").closest(".pq-info-row");
    expect(deliveryRow.querySelector(".pq-info-value")).toHaveClass("pq-info-value--overdue");
    expect(quoteCss).toMatch(/\.pq-info-panel \.pq-info-value--overdue\s*\{[^}]*color:\s*#dc2626;/);
  });

  it("retira del detalle Material, Descripción, Estado actual, recibo de pago y clasificación", () => {
    renderDetail({
      material: "Vinil",
      description: "Descripción privada de prueba",
      payment_status: PAYMENT_STATUS.PAID,
      invoice_payment: "supabase://payment-invoice/orders/payment-receipt.png",
    });

    expect(screen.queryByText("Material")).not.toBeInTheDocument();
    expect(screen.queryByText("Descripción")).not.toBeInTheDocument();
    expect(screen.queryByText("Estado actual")).not.toBeInTheDocument();
    expect(screen.queryByText("Comprobante de pago")).not.toBeInTheDocument();
    expect(screen.queryByText("Clasificación de producción")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver comprobante de facturación" })).not.toBeInTheDocument();
    expect(document.querySelector(".pq-detail-production-card")).not.toBeInTheDocument();
    expect(uploadAssetMocks.createSignedOrderAssetUrlFromStoredUrl).not.toHaveBeenCalled();

    expect(quoteCss).toMatch(/\.pq-root \.pq-order-detail-drawer\s*\{[^}]*border-radius:\s*0\s*!important/s);
  });

  it("conserva el teléfono de contacto en la información de la orden", () => {
    renderDetail({ client_contact: "809-555-0101" });

    expect(screen.getByText("Teléfono")).toBeInTheDocument();
    expect(screen.getByText("809-555-0101")).toBeInTheDocument();
  });

  it("renderiza de inmediato la información general aunque el voucher siga pendiente", () => {
    renderDetail({ client_contact: "809-555-0101" });

    expect(screen.getByText("Cliente de prueba")).toBeInTheDocument();
    expect(screen.getByText("Teléfono")).toBeInTheDocument();
    expect(screen.getByText("809-555-0101")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Cargando voucher de la orden..." })).toBeInTheDocument();
  });

  it("contiene el skeleton del voucher en su propio marco para que no cubra todo el drawer", () => {
    renderDetail({});
    const skeleton = screen.getByRole("status", { name: "Cargando voucher de la orden..." });
    // The skeleton is position:absolute, so it must live inside a relative frame within the voucher card.
    expect(skeleton.closest(".pq-voucher-image-frame")).not.toBeNull();
    expect(skeleton.closest(".pq-detail-preview-card")).not.toBeNull();
  });

  it("muestra el skeleton del voucher hasta que la imagen realmente carga", async () => {
    let resolveAsset;
    fileAccessMocks.resolveOrderAssetUrl.mockImplementation(() => new Promise((resolve) => { resolveAsset = resolve; }));
    renderDetail();

    expect(screen.getByRole("status", { name: "Cargando voucher de la orden..." })).toBeInTheDocument();
    expect(screen.queryByAltText("Voucher de la orden")).not.toBeInTheDocument();

    await act(async () => resolveAsset("https://signed.example.com/voucher.webp"));
    const image = await screen.findByAltText("Voucher de la orden");
    expect(image).toHaveClass("is-loading");
    expect(screen.getByRole("status", { name: "Cargando voucher de la orden..." })).toBeInTheDocument();

    fireEvent.load(image);
    expect(screen.queryByRole("status", { name: "Cargando voucher de la orden..." })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Ver completo" })).toBeInTheDocument();
  });

  describe("banner de siguiente acción", () => {
    const banner = () => screen.queryByLabelText("Siguiente acción de la orden");
    const authorizedAt = { production_authorized_at: "2026-11-02T12:00:00.000Z", production_authorized_by: "cashier-2" };

    it("pide autorizar la orden cuando solo falta la autorización y el botón usa el mismo manejador que el pie", () => {
      const onAuthorizeProduction = vi.fn();
      renderDetail({ payment_status: PAYMENT_STATUS.PAID }, { onAuthorizeProduction });

      expect(banner()).toHaveAttribute("data-next-action", "authorize");
      expect(banner()).toHaveTextContent("Autoriza la orden para enviarla a Producción");
      fireEvent.click(within(banner()).getByRole("button", { name: "Autorizar para Producción" }));

      expect(onAuthorizeProduction).toHaveBeenCalledTimes(1);
      expect(onAuthorizeProduction).toHaveBeenCalledWith(expect.objectContaining({ id: baseOrder.id }));
    });

    it("avisa que el pago parcial no se podrá entregar hasta que se marque como pagado", () => {
      renderDetail({ payment_status: PAYMENT_STATUS.PARTIAL }, { onAuthorizeProduction: vi.fn() });

      expect(banner()).toHaveTextContent("no se entregará hasta que se marque como pagada o a crédito");
    });

    it("pide definir el estado de pago cuando aún no es pagado, parcial ni crédito", () => {
      const onOpenPayment = vi.fn();
      renderDetail({}, { onAuthorizeProduction: vi.fn(), onOpenPayment });

      expect(banner()).toHaveAttribute("data-next-action", "set-payment");
      expect(banner()).toHaveTextContent("Define el estado de pago");
      fireEvent.click(within(banner()).getByRole("button", { name: "Gestionar pagos" }));

      expect(onOpenPayment).toHaveBeenCalledWith(expect.objectContaining({ id: baseOrder.id }));
    });

    it("avisa que con pago parcial una orden terminada no se puede entregar, como alerta", () => {
      renderDetail(
        { status: "in_Completed", payment_status: PAYMENT_STATUS.PARTIAL, ...authorizedAt },
        { onOpenPayment: vi.fn(), canResolveProductionPartialPaymentEligible: true },
      );

      const alert = screen.getByRole("alert", { name: "Siguiente acción de la orden" });
      expect(alert).toHaveAttribute("data-next-action", "delivery-blocked");
      expect(alert).toHaveTextContent("No se puede entregar: pago parcial");
      expect(within(alert).getByRole("button", { name: "Gestionar pagos" })).toBeEnabled();
    });

    it("no ofrece un botón que el pie no permite: sin manejador o sin permiso no hay CTA", () => {
      renderDetail(
        { status: "in_Completed", payment_status: PAYMENT_STATUS.PARTIAL, ...authorizedAt },
        { onOpenPayment: vi.fn(), canResolveProductionPartialPaymentEligible: false },
      );

      expect(banner()).toHaveAttribute("data-next-action", "delivery-blocked");
      expect(within(banner()).queryByRole("button")).not.toBeInTheDocument();
    });

    it("explica los archivos incompletos sin botón y coincide con el botón deshabilitado del pie", () => {
      renderDetail(
        {
          payment_status: PAYMENT_STATUS.PAID,
          order_production_files: [{ id: "f1", design_asset_role: "client_source", url: "supabase://order-docs/orders/p.pdf" }],
        },
        { onAuthorizeProduction: vi.fn() },
      );

      expect(banner()).toHaveAttribute("data-next-action", "files-incomplete");
      expect(banner()).toHaveTextContent("Completa el área de producción de cada archivo para continuar.");
      expect(within(banner()).queryByRole("button")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Autorizar para Producción" })).toBeDisabled();
    });

    it("deshabilita el botón del banner mientras se autoriza", () => {
      renderDetail({ payment_status: PAYMENT_STATUS.PAID }, { onAuthorizeProduction: vi.fn(), authorizingProduction: true });

      expect(within(banner()).getByRole("button", { name: "Autorizando..." })).toBeDisabled();
    });

    it("informa que ya está autorizada y reemplaza la nota anterior", () => {
      renderDetail({ payment_status: PAYMENT_STATUS.PAID, ...authorizedAt }, { onAuthorizeProduction: vi.fn() });

      expect(banner()).toHaveAttribute("data-next-action", "authorized-waiting");
      expect(banner()).toHaveTextContent("Producción autorizada");
      expect(screen.queryByText(/El responsable operativo puede continuar el envío/)).not.toBeInTheDocument();
    });

    it("no muestra banner en una orden entregada", () => {
      renderDetail({ status: "in_Delivered", payment_status: PAYMENT_STATUS.PAID }, { onAuthorizeProduction: vi.fn() });

      expect(banner()).not.toBeInTheDocument();
    });
  });

  describe("voucher de la orden en grande", () => {
    const loadVoucher = async () => {
      fileAccessMocks.resolveOrderAssetUrl.mockResolvedValue("https://signed.example.com/voucher.webp");
      const view = renderDetail();
      const image = await screen.findByAltText("Voucher de la orden");
      fireEvent.load(image);
      return view;
    };
    const viewer = () => document.querySelector(".designer-asset-review-drawer.is-centered");

    it("pide la variante liviana (preview) como Diseño, no el archivo original", async () => {
      await loadVoucher();

      expect(fileAccessMocks.resolveOrderAssetUrl).toHaveBeenCalledWith(
        "supabase://order-previews/orders/orden-trabajo.webp",
        expect.objectContaining({ variant: "preview", download: false }),
      );
    });

    it("recurre al archivo original solo si la variante preview falla", async () => {
      fileAccessMocks.resolveOrderAssetUrl
        .mockRejectedValueOnce(new Error("preview unavailable"))
        .mockResolvedValue("https://signed.example.com/original.png");
      renderDetail();

      expect(await screen.findByAltText("Voucher de la orden")).toHaveAttribute("src", "https://signed.example.com/original.png");
      expect(fileAccessMocks.resolveOrderAssetUrl).toHaveBeenLastCalledWith(
        "supabase://order-previews/orders/orden-trabajo.webp",
        expect.objectContaining({ variant: "original" }),
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("abre el modal centrado al pulsar el voucher, sin abrir otra pestaña", async () => {
      await loadVoucher();
      expect(viewer()).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Ver voucher en grande" }));

      expect(viewer()).not.toBeNull();
      expect(screen.getByAltText("Vista previa de Voucher de la orden")).toHaveAttribute("src", "https://signed.example.com/voucher.webp");
      expect(fileAccessMocks.openOrderAssetUrl).not.toHaveBeenCalled();
    });

    it("abre el mismo modal con Ver completo y reutiliza la URL ya cargada", async () => {
      await loadVoucher();
      const callsBefore = fileAccessMocks.resolveOrderAssetUrl.mock.calls.length;

      fireEvent.click(screen.getByRole("button", { name: "Ver completo" }));

      expect(viewer()).not.toBeNull();
      expect(fileAccessMocks.openOrderAssetUrl).not.toHaveBeenCalled();
      expect(fileAccessMocks.resolveOrderAssetUrl.mock.calls.length).toBe(callsBefore);
    });

    it("Escape cierra solo el modal del voucher y deja abierto el detalle de la orden", async () => {
      await loadVoucher();
      fireEvent.click(screen.getByRole("button", { name: "Ver completo" }));
      expect(viewer()).not.toBeNull();

      fireEvent.keyDown(viewer(), { key: "Escape" });

      await waitFor(() => expect(viewer()).toBeNull());
      expect(document.querySelector(".pq-order-detail-drawer-overlay")).not.toHaveClass("is-closing");
    });
  });

  it("muestra error recuperable o ausencia cuando no hay voucher disponible", async () => {
    fileAccessMocks.resolveOrderAssetUrl.mockRejectedValue(new Error("gateway unavailable"));
    renderDetail();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el voucher de la orden.");

    renderDetail({ preview_image: null });
    expect(screen.getByText("No hay voucher de la orden cargado.")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Cargando voucher de la orden..." })).not.toBeInTheDocument();
  });
  it("mantiene header y footer visibles con cuerpo desplazable y esquinas uniformes", () => {
    renderDetail();
    const modal = document.querySelector(".pq-overlay > .pq-modal");
    const body = modal.querySelector(":scope > .pq-modal-body");
    const footer = modal.querySelector(":scope > .pq-modal-footer");
    expect(body.nextElementSibling).toBe(footer);
    expect(footer).toHaveTextContent("Cerrar");

    const css = quoteCss;

    expect(css).toMatch(/\.pq-modal\s*,\s*\.pq-dialog\s*\{[^}]*overflow:\s*auto/s);
    expect(css).toMatch(/\.pq-overlay > \.pq-modal\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*overflow:\s*hidden/s);
    expect(css).toMatch(/\.pq-overlay > \.pq-modal > \.pq-modal-body\s*\{[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto/s);
    expect(css).toMatch(/\.pq-overlay > \.pq-modal > \.pq-modal-body > \*\s*\{[^}]*flex-shrink:\s*0/s);
    expect(css).toMatch(/\.pq-modal-footer\s*\{[^}]*border-top:\s*1px solid var\(--pq-border\);[^}]*background:\s*#ffffff/s);
    expect(css).toMatch(/\.pq-modal-footer\s*\{[^}]*justify-content:\s*flex-end/s);
    expect(css).toMatch(/\.pq-modal-primary-actions\s*\{[^}]*flex:\s*0 1 auto;[^}]*justify-content:\s*flex-end/s);
    expect(css).toMatch(/\.pq-modal-header\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*z-index:\s*\d+;[^}]*background:\s*#ffffff/s);
    expect(css).toMatch(/\.pq-modal\s*,\s*\.pq-dialog\s*\{[^}]*border-radius:\s*28px/s);
    expect(css).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.pq-modal\s*\{[^}]*border-radius:\s*24px/s);
    expect(css).toMatch(/\.pq-modal-primary-actions\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap/s);
    expect(css).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.pq-modal-footer\s*\{[^}]*justify-content:\s*flex-end/s);
    expect(css).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.pq-modal-footer\s*\{[^}]*flex-direction:\s*row;[^}]*flex-wrap:\s*wrap/s);
    expect(css).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.pq-modal-primary-actions\s*\{[^}]*flex-direction:\s*row;[^}]*justify-content:\s*flex-end/s);
    expect(css).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.pq-modal-footer\s*>\s*\.pq-btn\s*\{[^}]*width:\s*auto;[^}]*min-width:\s*max-content/s);
  });

  it("oculta adjuntos, referencias y clasificación de producción en Caja", () => {
    renderDetail({
      order_production_files: [
        baseOrder.order_production_files[0],
        { ...baseOrder.order_production_files[0], id: "production-file-2", production_area_code: null },
      ],
    });

    expect(screen.queryByText("Archivos Adjuntos")).not.toBeInTheDocument();
    expect(screen.queryByText("file-cliente.pdf")).not.toBeInTheDocument();
    expect(screen.queryByText("Imágenes de referencia")).not.toBeInTheDocument();
    expect(screen.queryByText("Clasificación de producción")).not.toBeInTheDocument();
    expect(document.querySelector(".pq-detail-production-card")).not.toBeInTheDocument();
    expect(document.querySelector(".pq-detail-preview-card")).toBeInTheDocument();
  });

  it("mantiene la información y voucher en dos columnas con drawer sin radio", () => {
    const css = quoteCss;

    expect(css).toMatch(/\.pq-detail-grid\s*,\s*\.pq-payment-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
    expect(css).toMatch(/@media\s*\(max-width:\s*\d+px\)[\s\S]*?\.pq-detail-grid\s*,\s*\.pq-payment-grid\s*\{[^}]*grid-template-columns:\s*1fr/s);
    expect(css).toMatch(/\.pq-detail-grid\s*\.pq-detail-visual-column\s*\{[^}]*display:\s*grid;[^}]*gap:\s*16px/s);
    expect(css).toMatch(/\.pq-root \.pq-order-detail-drawer\s*\{[^}]*border-radius:\s*0\s*!important/s);
    expect(css).toMatch(/\.pq-voucher-skeleton\s*\{[^}]*aspect-ratio:\s*4\s*\/\s*3/s);
  });
  it("ubica pago y devolución en el footer y conserva callbacks y etiqueta por flujo", async () => {
    const onOpenPayment = vi.fn();
    const onOpenReturnModal = vi.fn();
    renderDetail({}, { onOpenPayment, onOpenReturnModal });

    const footer = document.querySelector(".pq-modal-footer");
    const body = document.querySelector(".pq-modal-body");
    const paymentButton = within(footer).getByRole("button", { name: "Gestionar pagos" });
    const returnButton = within(footer).getByRole("button", { name: "Devolver al Vendedor" });
    expect(footer).toContainElement(paymentButton);
    expect(footer).toContainElement(returnButton);
    expect(body).not.toContainElement(paymentButton);
    expect(body).not.toContainElement(returnButton);
    expect(document.querySelector(".pq-payment-panel")).not.toBeInTheDocument();

    await userEvent.setup().click(paymentButton);
    await userEvent.setup().click(returnButton);
    expect(onOpenPayment).toHaveBeenCalledWith(baseOrder);
    expect(onOpenReturnModal).toHaveBeenCalledWith(baseOrder);
  });

  it("permite gestionar un pago parcial elegible postproducción desde el detalle y pasa la misma orden", async () => {
    const onOpenPayment = vi.fn();
    render(
      <QuoteOrderDetailModal
        open
        onClose={vi.fn()}
        order={eligibleProductionPartialOrder}
        onOpenPayment={onOpenPayment}
        canResolveProductionPartialPaymentEligible
      />,
    );

    const footer = document.querySelector(".pq-modal-footer");
    const paymentButton = within(footer).getByRole("button", { name: "Gestionar pagos" });
    expect(footer).toContainElement(paymentButton);
    await userEvent.setup().click(paymentButton);
    expect(onOpenPayment).toHaveBeenCalledWith(eligibleProductionPartialOrder);
  });

  it.each([false, undefined])("no habilita la acción postproducción cuando la elegibilidad es %s", (eligibility) => {
    renderDetail(eligibleProductionPartialOrder, eligibility === undefined ? {} : {
      canResolveProductionPartialPaymentEligible: eligibility,
    });

    expect(screen.getByRole("button", { name: "Gestionar pagos" })).toBeDisabled();
  });

  it("conserva la acción de corrección de pago confirmada", () => {
    renderDetail({ payment_status: PAYMENT_STATUS.PAID }, { canCorrectPayment: true });

    expect(within(document.querySelector(".pq-modal-footer")).getByRole("button", { name: "Gestionar pagos" })).toBeEnabled();
  });

  it("respeta las condiciones actuales y conserva la autorización de producción", async () => {
    const onAuthorizeProduction = vi.fn();
    const { rerender } = renderDetail({
      payment_status: "pagado",
      order_production_files: [{
        ...baseOrder.order_production_files[0],
        production_area_code: "digital",
        material_names: ["Vinil"],
        termination_name: "Corte",
      }],
    }, { onAuthorizeProduction });

    const productionButton = within(document.querySelector(".pq-modal-footer")).getByRole("button", { name: "Autorizar para Producción" });
    // The next-action banner at the top of the body offers the same action with the same handler.
    expect(screen.getAllByRole("button", { name: "Autorizar para Producción" })).toHaveLength(2);
    expect(productionButton).toBeEnabled();
    expect(screen.getByRole("button", { name: "Gestionar pagos" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Devolver al/ })).not.toBeInTheDocument();
    await userEvent.setup().click(productionButton);
    expect(onAuthorizeProduction).toHaveBeenCalledWith(expect.objectContaining({ id: baseOrder.id, payment_status: "pagado" }));

    rerender(<QuoteOrderDetailModal open onClose={vi.fn()} order={{ ...baseOrder, is_archived_quote: true }} />);
    expect(screen.queryByRole("button", { name: "Devolver al Vendedor" })).not.toBeInTheDocument();
  });

  it("mantiene deshabilitada la autorización y explica datos incompletos en un tooltip", () => {
    renderDetail({
      payment_status: PAYMENT_STATUS.PAID,
      order_production_files: [{
        ...baseOrder.order_production_files[0],
        production_area_code: null,
        material_names: [],
        termination_name: "",
      }],
    }, { onAuthorizeProduction: vi.fn() });

    const footer = document.querySelector(".pq-modal-footer");
    const disabledAction = within(footer).getByRole("button", { name: "Autorizar para Producción" });
    expect(disabledAction).toBeDisabled();
    const blocker = disabledAction.closest(".pq-payment-authorization-blocker");
    const tooltip = blocker.querySelector('[role="tooltip"]');
    expect(blocker).toHaveAttribute("tabindex", "0");
    expect(blocker).toHaveAttribute("aria-describedby", tooltip.id);
    expect(tooltip).toHaveTextContent(/Completa el área de producción de cada archivo/);
    expect(blocker.children).toHaveLength(2);
    expect(blocker.querySelector(".pq-production-authorization-tooltip")).toHaveClass("pq-production-authorization-tooltip");
    expect(quoteCss).toMatch(/\.pq-payment-authorization-blocker:focus-visible\s*\{[^}]*outline:\s*2px solid #93c5fd/s);
    expect(quoteCss).toMatch(/\.pq-payment-authorization-blocker:hover[\s\S]*?\.pq-production-authorization-tooltip/);
    expect(quoteCss).toMatch(/\.pq-payment-authorization-blocker:focus-within[\s\S]*?\.pq-production-authorization-tooltip/);
  });

  it("muestra en tooltip por qué se bloquea autorización cuando el pago no es elegible", () => {
    renderDetail({ payment_status: PAYMENT_STATUS.PENDING }, { onAuthorizeProduction: vi.fn() });

    const footer = document.querySelector(".pq-modal-footer");
    const disabledAction = within(footer).getByRole("button", { name: "Autorizar para Producción" });
    expect(disabledAction).toBeDisabled();
    const blocker = disabledAction.closest(".pq-payment-authorization-blocker");
    expect(footer).toContainElement(blocker);
    const tooltip = blocker.querySelector('[role="tooltip"]');
    expect(blocker).toHaveAttribute("tabindex", "0");
    expect(blocker).toHaveAttribute("aria-describedby", tooltip.id);
    expect(tooltip).toHaveTextContent("Para autorizar la producción, el pago debe estar Pagado, Parcial o Crédito.");
    expect(blocker.children).toHaveLength(2);
    expect(quoteCss).toMatch(/\.pq-production-authorization-tooltip\s*\{[^}]*visibility:\s*hidden/s);
    expect(quoteCss).toMatch(/max-width:\s*min\(280px,\s*calc\(100vw\s*-\s*32px\)\)/);
  });

  it.each([
    ["fuera de Caja", { status: "in_Production" }],
    ["ya autorizada", { production_authorized_at: "2026-10-21T12:00:00Z" }],
    ["archivada", { is_archived_quote: true }],
    ["bloqueada", { operational_status: "blocked" }],
  ])("no presenta autorización para una orden %s", (_label, orderOverrides) => {
    renderDetail({ payment_status: PAYMENT_STATUS.PAID, ...orderOverrides }, { onAuthorizeProduction: vi.fn() });
    expect(screen.queryByRole("button", { name: "Autorizar para Producción" })).not.toBeInTheDocument();
  });

  it("no presenta autorización cuando Caja no proporciona callback", () => {
    renderDetail({ payment_status: PAYMENT_STATUS.PAID });
    expect(screen.queryByRole("button", { name: "Autorizar para Producción" })).not.toBeInTheDocument();
  });
});
