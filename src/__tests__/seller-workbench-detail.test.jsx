import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import OrderDetailModal from "../components/orders/OrderDetailModal";
import SellerOrderDetail from "../components/orders/SellerOrderDetail";
import { resolveOrderAssetUrl } from "../utils/fileAccess";
import { getProfileName } from "../services/profilesService";

vi.mock("../../supabaseClient", () => ({ supabase: {} }));
vi.mock("../hooks/useOrderParticipation", () => ({ useOrderParticipation: () => ({ timeline: [] }) }));
vi.mock("../services/profilesService", () => ({ getProfileName: vi.fn() }));
vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl: vi.fn(),
  requiresOrderAssetGateway: () => true,
  openOrderAssetUrl: vi.fn(),
}));

const base = {
  id: "order-1", status: "Pending", payment_status: "Pending_Payment",
  order_design_type: "INTERNAL_DESING", client_name: "Taller", tracking_token: "test",
  created_at: "2026-12-16T12:00:00.000Z",
};
const detail = (order, props = {}) => (
  <OrderDetailModal open order={order} detailSections={SellerOrderDetail} onClose={vi.fn()} {...props} />
);
const tab = name => screen.getByRole("tab", { name });
const banner = () => screen.getByLabelText("Siguiente acción de la orden");

describe("Detalle de Ventas", () => {
  it("conserva los adjuntos históricos de Semiadmin sin duplicarlos ni mostrarlos en Ventas", async () => {
    const user = userEvent.setup();
    const order = {
      ...base,
      created_by: "designer-1", designer_id: "designer-1",
      order_file_url: ["arte.pdf", "boceto.pdf", "boceto.pdf"],
      order_production_files: [{ url: "arte.pdf", design_asset_role: "production", filename: "arte.pdf" }],
    };
    getProfileName.mockResolvedValueOnce({ data: { name: "Diseño" } });
    const { rerender } = render(detail(order, { appearance: "designer", adminActions: <span>Panel</span> }));
    await user.click(tab("Archivos (2)"));
    expect(screen.getAllByRole("link", { name: "Descargar boceto.pdf" })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Otros adjuntos" })).toBeVisible();
    rerender(detail(order, { appearance: "designer" }));
    expect(tab("Archivos (1)")).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("link", { name: "Descargar boceto.pdf" })).toBeNull();
  });

  it("mantiene la gestión de Semiadmin separada y conserva su borrador al revisar la orden", async () => {
    const user = userEvent.setup();
    render(detail(base, { appearance: "designer", adminActions: <input aria-label="Motivo" /> }));
    expect(screen.getByRole("dialog")).toHaveClass("designer-order-detail-drawer");
    expect(screen.queryByRole("textbox", { name: "Motivo" })).toBeNull();
    await user.click(tab("Información"));
    await user.keyboard("{End}");
    expect(tab("Gestión")).toHaveFocus();
    await user.type(screen.getByRole("textbox", { name: "Motivo" }), "Verificar medidas");
    await user.click(tab("Historial"));
    expect(screen.queryByRole("textbox", { name: "Motivo" })).toBeNull();
    await user.click(tab("Gestión"));
    expect(screen.getByRole("textbox", { name: "Motivo" })).toHaveValue("Verificar medidas");
  });

  it("no añade Gestión a Ventas y deja el foco en los controles visibles", async () => {
    const user = userEvent.setup();
    render(detail(base, { appearance: "designer" }));
    expect(screen.queryByRole("tab", { name: "Gestión" })).toBeNull();
    await user.click(tab("Historial"));
    await user.tab();
    expect(screen.getByRole("tabpanel")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Link de seguimiento" })).toHaveFocus();
  });

  it("mantiene la orden y su envío al navegar por teclado, y reinicia la pestaña entre órdenes", async () => {
    const user = userEvent.setup();
    const onSendToDesigner = vi.fn();
    const { rerender } = render(detail(base, { onSendToDesigner }));
    expect(banner()).toHaveTextContent("Envía la orden a Diseño");
    await user.click(tab("Información"));
    await user.keyboard("{ArrowRight}");
    expect(tab("Archivos")).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("aún no tiene archivos");
    await user.keyboard("{End}");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Sin registros");
    await user.keyboard("{Home}");
    await user.click(within(banner()).getByRole("button", { name: "Enviar a Diseño" }));
    expect(onSendToDesigner).toHaveBeenCalledWith(base);
    await user.click(tab("Historial"));
    rerender(detail({ ...base, id: "order-2", client_name: "Imprenta" }));
    expect(tab("Información")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Imprenta");
  });

  it("muestra el CTA de envío en el banner para Semiadmin y usa el mismo handler", async () => {
    const user = userEvent.setup();
    const onSendToDesigner = vi.fn();
    render(detail(base, { appearance: "designer", adminActions: <span>Panel</span>, onSendToDesigner }));
    const cta = within(banner()).getByRole("button", { name: "Enviar a Diseño" });
    expect(cta).toBeVisible();
    await user.click(cta);
    expect(onSendToDesigner).toHaveBeenCalledWith(base);
  });

  it("distingue referencias de adjuntos externos y conserva los errores de la vista previa", async () => {
    const user = userEvent.setup();
    const onSendToQuotation = vi.fn();
    const external = { ...base, order_design_type: "EXTERNAL_DESING" };
    const { rerender } = render(detail(external, { onSendToQuotation }));
    expect(banner()).toHaveTextContent("Faltan adjuntos");
    expect(within(banner()).queryByRole("button")).toBeNull();
    resolveOrderAssetUrl.mockRejectedValue(new Error("private"));
    const ready = { ...external, order_file_url: ["file.pdf"], preview_image: "preview.png" };
    rerender(detail(ready, { onSendToQuotation }));
    expect(banner()).toHaveTextContent("Envía la orden a Caja");
    expect(within(banner()).queryByRole("button")).toBeNull();
    await user.click(tab("Archivos"));
    expect(await within(screen.getByRole("tabpanel")).findByText("Imagen no disponible")).toBeVisible();
    expect(screen.queryByText("private")).toBeNull();
    await user.click(tab("Información"));
    await user.click(screen.getByRole("button", { name: "Enviar a Caja" }));
    expect(onSendToQuotation).toHaveBeenCalledWith(ready);
  });

  it("prioriza la devolución y conserva los controles de Semiadmin fuera de las pestañas", async () => {
    const user = userEvent.setup();
    const returnHandoff = { id: "h1", return_reason: "Corregir medidas", cashier_name: "Laura" };
    const onReturnToCashier = vi.fn();
    render(detail(base, { returnHandoff, onReturnToCashier, adminActions: <button>Gestionar</button> }));
    expect(banner()).toHaveTextContent("Devuelta por Caja");
    expect(within(banner()).queryByRole("button")).toBeNull();
    expect(screen.getByText("Corregir medidas")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Regresar a Caja" }));
    expect(onReturnToCashier).toHaveBeenCalledWith(returnHandoff);
    await user.click(tab("Archivos"));
    expect(screen.getByRole("button", { name: "Gestionar" })).toBeVisible();
  });

  it("no muestra instrucciones de envío para órdenes bloqueadas o cerradas", () => {
    const { rerender } = render(detail({ ...base, operational_status: "blocked" }, { onSendToDesigner: vi.fn() }));
    expect(banner()).toHaveTextContent("Orden bloqueada");
    expect(within(banner()).queryByRole("button")).toBeNull();
    rerender(detail({ ...base, status: "in_Delivered" }));
    expect(screen.queryByLabelText("Siguiente acción de la orden")).toBeNull();
    expect(screen.queryByRole("button", { name: "Enviar a Diseño" })).toBeNull();
  });

  it("descarta el nombre tardío del diseñador de la orden anterior", async () => {
    let resolveFirst;
    getProfileName.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ data: { name: "Sofía" } });
    const design = { ...base, status: "in_Design", designer_id: "d1" };
    const { rerender } = render(detail(design));
    rerender(detail({ ...design, id: "order-2", designer_id: "d2" }));
    expect(await screen.findByText("En Diseño con Sofía")).toBeVisible();
    await act(async () => resolveFirst({ data: { name: "Jaime" } }));
    expect(banner()).toHaveTextContent("En Diseño con Sofía");
  });

  it("mantiene el detalle continuo de Administración", () => {
    render(<OrderDetailModal open order={base} primaryActionLabel="Asignar Orden" />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("button", { name: "Asignar Orden" })).toBeVisible();
    expect(screen.getByText(/Sin registros de participación/)).toBeVisible();
  });
});
