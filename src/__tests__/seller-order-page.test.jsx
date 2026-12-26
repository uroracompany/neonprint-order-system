import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ openOrderAssetUrl: vi.fn(), timeline: [] }));

vi.mock("../../supabaseClient", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("../utils/fileAccess", async (importOriginal) => ({ ...(await importOriginal()), openOrderAssetUrl: mocks.openOrderAssetUrl }));
vi.mock("../services/profilesService", () => ({ getProfileName: async () => ({ data: { name: "Laura Núñez" }, error: null }) }));
vi.mock("../services/invoicesService", () => ({ listInvoiceSteps: async () => ({ data: mocks.invoiceSteps || [], error: null }) }));
vi.mock("../hooks/useOrderParticipation", () => ({
  useOrderParticipation: () => ({ timeline: mocks.timeline, loading: false, error: null }),
}));

import SellerOrderPage from "../components/seller/SellerOrderPage";

const seller = { actorId: "seller-1", isSemiAdmin: false };
const semiAdmin = { actorId: "semi-1", isSemiAdmin: true };
const file = { id: "f1", url: "https://files.test/letrero.pdf", filename: "letrero.pdf", public_label: "Letrero", status: "pending", production_area_code: "gran_formato" };
const order = {
  id: "9f3a21b0-1111-4111-8111-111111111111",
  client_name: "Hotel Marea",
  client_contact: "809-555-0199",
  seller_id: "seller-1",
  created_by: "seller-1",
  status: "Pending",
  payment_status: "Pending_Payment",
  order_design_type: "INTERNAL_DESING",
  tracking_token: "token",
  description: null,
  order_production_files: [],
  created_at: "2026-12-24T12:00:00.000Z",
  updated_at: "2026-12-24T12:00:00.000Z",
};
const getHistory = () => screen.getByRole("heading", { name: "Historial" }).closest("section");
const button = (name) => screen.getByRole("button", { name });
const setup = (changes = {}, props = {}) => {
  const spies = { onBack: vi.fn(), onAction: vi.fn(), onRetry: vi.fn() };
  const shown = { ...order, ...changes };
  const view = render(<SellerOrderPage order={shown} actor={seller} {...spies} {...props} />);
  return { ...spies, ...view, shown };
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.timeline = [];
  mocks.invoiceSteps = [];
});

describe("the page of an order of Sales", () => {
  it("shows the order step by step and sends it to Diseño", () => {
    const { onAction, onBack, shown } = setup();
    expect(screen.getByRole("heading", { level: 2, name: /Hotel Marea/ })).toBeInTheDocument();
    const steps = within(screen.getByRole("list", { name: "Seguimiento de la orden" })).getAllByRole("listitem");
    expect(steps).toHaveLength(7);
    expect(steps.find((step) => step.getAttribute("aria-current") === "step")).toHaveTextContent("Pendiente");
    expect(screen.getByText("Envíala a Diseño")).toBeInTheDocument();
    fireEvent.click(button("Enviar a Diseño"));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "send_to_designer" }), shown);
    fireEvent.click(button("Regresar a las órdenes"));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows the work as text, with nothing where Sales could write", () => {
    const { container } = setup({ description: "Letrero para la entrada" });
    expect(screen.getByText("Letrero para la entrada")).toBeInTheDocument();
    expect(container.querySelector("textarea, input")).toBeNull();
    expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
  });

  it("has no main button when there is nothing to do", () => {
    setup({ status: "in_Production", order_production_files: [file] });
    expect(screen.getByText("Está en Producción")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Enviar/ })).not.toBeInTheDocument();
  });

  it("answers a return from Caja", () => {
    const { onAction } = setup({ status: "in_Quote" }, { handoff: { id: "h1", cashier_name: "Rosa Gil", return_reason: "El monto no coincide." } });
    expect(screen.getByText("Rosa, de Caja")).toBeInTheDocument();
    expect(screen.getByText("El monto no coincide.")).toBeInTheDocument();
    fireEvent.click(button("Regresar a Caja"));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "return_to_cashier" }), expect.anything());
  });

  it("offers the link and the edit in sight, WhatsApp with the client, and the rest in the menu", () => {
    const { onAction, shown } = setup();
    fireEvent.click(button(/Editar/));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "edit" }), shown);
    expect(screen.getAllByRole("link", { name: /WhatsApp/ })).toHaveLength(1);
    fireEvent.click(button(/Más acciones/));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Cancelar orden"]);
  });

  it("copies the phone and says so in the same place", async () => {
    const writeText = vi.fn().mockResolvedValue();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    setup();
    fireEvent.click(button("Copiar el teléfono 809-555-0199"));
    expect(await screen.findByText("Copiado")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("809-555-0199");
    vi.unstubAllGlobals();
  });

  it("downloads the files; only a Semi-Administrador sees the references among them, and Gestión", async () => {
    const worked = { status: "in_Production", designer_id: "d2", reference_images: ["https://files.test/referencia.png"], order_production_files: [file] };
    const management = <p>Herramientas</p>;
    const { unmount } = setup(worked);
    expect(await screen.findByText("Laura Núñez")).toBeInTheDocument();
    fireEvent.click(button("Descargar Letrero"));
    await waitFor(() => expect(mocks.openOrderAssetUrl).toHaveBeenCalledWith({ url: file.url, fileName: "letrero.pdf", download: true }));
    expect(screen.queryByText("Referencia 1")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Gestión" })).not.toBeInTheDocument();
    unmount();

    setup(worked, { actor: semiAdmin, management });
    expect(button("Descargar Referencia 1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Gestión" })).toBeInTheDocument();
    expect(screen.getByText("Herramientas")).toBeVisible();
  });

  it("says what went wrong with a download next to its file", async () => {
    mocks.openOrderAssetUrl.mockRejectedValueOnce(new Error("network"));
    setup({ status: "in_Production", order_production_files: [file] });
    fireEvent.click(button("Descargar Letrero"));
    expect(await within(screen.getByText("Letrero").closest("li")).findByRole("alert")).toBeInTheDocument();
  });

  it("shows at once what the list knows; the files arrive after", () => {
    setup({ description: "Letrero para la entrada", order_production_files: undefined }, { loading: true, management: <p>Herramientas</p> });
    expect(screen.getByText("Letrero para la entrada")).toBeInTheDocument();
    expect(screen.getByText("Cargando los archivos…")).toBeInTheDocument();
    expect(screen.queryByText("Herramientas")).not.toBeInTheDocument();
  });

  it("asks for the files again when they did not load, instead of saying that there are none", () => {
    const { onRetry } = setup({ order_production_files: undefined });
    fireEvent.click(button("Reintentar"));
    expect(onRetry).toHaveBeenCalled();
  });

  it("says who still has to bring the work, the Voucher and the files", () => {
    const { unmount } = setup({ status: "in_Design" });
    expect(screen.getByText("La escribe Diseño")).toBeInTheDocument();
    expect(screen.getByText("Lo sube Diseño")).toBeInTheDocument();
    expect(screen.getByText(/^Los sube Diseño/)).toBeInTheDocument();
    unmount();
    setup({ order_design_type: "EXTERNAL_DESING" });
    expect(screen.getByText("Sin voucher")).toBeInTheDocument();
    expect(screen.queryByText("La escribe Diseño")).not.toBeInTheDocument();
  });

  it("shows the latest movement first, with the returns of Caja among them", () => {
    mocks.timeline = [{ action: "Orden creada", user_name: "Carla", timestamp: "2026-12-20T12:00:00Z", metadata: {} }];
    setup({}, { returns: [{ id: "h1", recipient_name: "Carla", cashier_name: "Rosa Gil", returned_at: "2026-12-22T12:00:00Z", return_reason: "Falta el monto" }] });
    const history = getHistory();
    const events = within(history).getAllByRole("listitem");
    expect(events.map((event) => event.textContent)).toEqual([expect.stringContaining("Falta el monto"), expect.stringContaining("Orden creada")]);
    expect(events[0].querySelector("time")).toHaveAttribute("datetime", "2026-12-22T12:00:00Z");
  });

  it("says each thing of a movement once and marks what came after the delivery date", () => {
    mocks.timeline = [
      { action: "Asignado al área: Corte", user_name: "Pedro", timestamp: "2026-12-20T12:00:00Z", metadata: { production_area: "Corte" } },
      { action: "Archivo agregado: logo.pdf", user_name: "Mónica", timestamp: "2026-12-22T12:00:00Z", metadata: { filename: "logo.pdf", production_area: "Stickers" } },
    ];
    setup({ delivery_date: "2026-12-21" });
    const [file, area] = within(getHistory()).getAllByRole("listitem");
    expect(within(file).getByText("Archivo agregado")).toBeInTheDocument();
    expect(within(file).getByText("logo.pdf")).toBeInTheDocument();
    expect(within(file).getByText("Stickers")).toBeInTheDocument();
    expect(file.querySelector("time")).toHaveAttribute("title", "Después de la fecha de entrega");
    expect(within(area).getAllByText(/Corte/)).toHaveLength(1);
    expect(area.querySelector("time")).not.toHaveAttribute("title");
  });

  it("shows the latest movements of a long history, and all of them with its button", () => {
    mocks.timeline = Array.from({ length: 9 }, (_, index) => ({ action: `Paso ${index + 1}`, user_name: "Carla", timestamp: `2026-12-1${index}T12:00:00Z`, metadata: {} }));
    setup();
    const history = getHistory();
    const titles = () => within(history).getAllByRole("listitem").map((event) => within(event).getByText(/^Paso/).textContent);
    expect(within(history).getByText("9 movimientos")).toBeInTheDocument();
    expect(titles()).toEqual(["Paso 9", "Paso 8", "Paso 7", "Paso 6", "Paso 5"]);
    fireEvent.click(within(history).getByRole("button", { name: "Ver los 9 movimientos" }));
    expect(titles()).toHaveLength(9);
    fireEvent.click(within(history).getByRole("button", { name: "Ver solo los últimos 5" }));
    expect(titles()).toHaveLength(5);
  });

  it("shows a history one movement over the limit whole, and says when there is none", () => {
    mocks.timeline = Array.from({ length: 6 }, (_, index) => ({ action: `Paso ${index + 1}`, user_name: "Carla", timestamp: `2026-12-1${index}T12:00:00Z`, metadata: {} }));
    const { unmount } = setup();
    expect(within(getHistory()).getAllByRole("listitem")).toHaveLength(6);
    expect(within(getHistory()).queryByRole("button")).not.toBeInTheDocument();
    unmount();
    mocks.timeline = [];
    setup();
    expect(within(getHistory()).getByText("Sin movimientos todavía")).toBeInTheDocument();
  });

  it("shows the invoice of Diseño to read it, and lets Ventas make the one of a design of the client", async () => {
    const invoice = { id: "f1", order_id: order.id, code: "F-1001", status: "partial", owner_id: "designer-1", total: 12400, paid: 6200, balance: 6200, authorized_at: "2026-12-24T14:00:00Z" };
    mocks.invoiceSteps = [{ action: "Factura F-1001 autorizada", user_name: "Julia Peña", timestamp: "2026-12-24T14:00:00Z", metadata: {} }];
    const { onAction, unmount, shown } = setup({ status: "in_Quote" }, { invoice, invoicesOn: true });
    const card = screen.getByRole("heading", { name: "Factura" }).closest("section");
    expect(card).toHaveTextContent("RD$ 12,400");
    fireEvent.click(within(card).getByRole("button", { name: "Ver factura" }));
    expect(onAction).toHaveBeenCalledWith({ key: "invoice" }, shown);
    await waitFor(() => expect(getHistory()).toHaveTextContent("Factura F-1001 autorizada"));
    unmount();
    setup({ order_design_type: "EXTERNAL_DESING" }, { invoicesOn: true });
    expect(screen.getAllByRole("button", { name: "Crear factura" }).length).toBeGreaterThan(0);
  });
});
