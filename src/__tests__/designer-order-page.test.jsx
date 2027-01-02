import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ updateDesignerOrder: vi.fn(), uploadVoucher: vi.fn(), validateImage: vi.fn(), files: null, filesProps: null, timeline: [{ action: "Creó la orden", user_name: "Laura Núñez", timestamp: "2026-12-23T12:00:00Z" }] }));
vi.mock("../../supabaseClient", () => ({ supabase: { supabaseUrl: "https://proyecto.example", rpc: async () => ({ data: [], error: null }) } }));
vi.mock("../services/designerOrdersService", () => ({ updateDesignerOrder: mocks.updateDesignerOrder, uploadVoucher: mocks.uploadVoucher }));
vi.mock("../services/profilesService", () => ({ getProfileName: async () => ({ data: { name: "Laura Núñez" }, error: null }) }));
vi.mock("../hooks/useDesignerFiles", () => ({ useDesignerFiles: () => mocks.files }));
vi.mock("../services/invoicesService", () => ({ listInvoiceSteps: async () => ({ data: mocks.invoiceSteps || [], error: null }) }));
vi.mock("../hooks/useOrderParticipation", () => ({ useOrderParticipation: () => ({ timeline: mocks.timeline, loading: false, error: null }) }));
vi.mock("../components/orders/OrderVoucherPreview", () => ({ default: () => <div>voucher guardado</div> }));
vi.mock("../components/orders/OrderFileThumbnail", () => ({ default: ({ name }) => <i>{name}</i> }));
vi.mock("../components/designer/DesignerOrderFiles", () => ({
  default: (props) => {
    mocks.filesProps = props;
    return <p ref={props.partRef}>{props.editable ? "archivos" : "archivos cerrados"}<button type="button" className="is-missing">archivo sin nombre</button></p>;
  },
}));
vi.mock("../utils/imageValidation", async (original) => ({ ...await original(), validateImage: mocks.validateImage }));

import DesignerOrderPage from "../components/designer/DesignerOrderPage";
import { forgetKeptState } from "../hooks/useKeptState";
import { ME, ORDER_ID, TEAM, makeDesignerOrder } from "../test-utils/designer-orders";

const image = new File(["x"], "voucher.png", { type: "image/png" });
const button = (name) => screen.getByRole("button", { name });
const voucherZone = () => screen.getByRole("group", { name: "Subir el voucher" });
const chooseVoucher = () => act(async () => { fireEvent.change(voucherZone().querySelector("input"), { target: { files: [image] } }); });
const work = () => screen.getByRole("textbox", { name: "Descripción del trabajo" });
const noField = () => screen.queryByRole("textbox", { name: "Descripción del trabajo" }) === null;
const write = async (text) => { fireEvent.change(work(), { target: { value: text } }); };
// The dark card has the button of the next step; the card of the invoice has its own.
const mainButton = () => within(document.querySelector(".op-summary")).getByRole("button", { name: "Crear factura" });
const press = (name) => act(async () => { fireEvent.click(button(name)); });

async function setup(order = {}, props = {}) {
  const spies = { onBack: vi.fn(), onAction: vi.fn(), onRefresh: vi.fn(async () => null), onMessage: vi.fn(), onAcknowledgeReview: vi.fn() };
  const value = makeDesignerOrder(order);
  let view;
  await act(async () => { view = render(<MemoryRouter><DesignerOrderPage order={value} actorId={ME} returns={[]} {...spies} {...props} /></MemoryRouter>); });
  return { ...spies, order: value, unmount: view.unmount };
}

beforeEach(() => {
  vi.resetAllMocks();
  forgetKeptState();
  globalThis.URL.createObjectURL = vi.fn(() => "blob:voucher");
  globalThis.URL.revokeObjectURL = vi.fn();
  mocks.files = { items: [], team: { ...TEAM, status: "loading" }, isBusy: false, hasUnsaved: false, isUploading: false };
  mocks.updateDesignerOrder.mockResolvedValue({ data: {}, error: null });
  mocks.uploadVoucher.mockResolvedValue("r2://order-previews/nuevo.png");
  mocks.validateImage.mockResolvedValue({ isValid: true });
});

describe("page of an order of Diseño", () => {
  it("says whose order it is, where it is and what happened to it", async () => {
    const { onBack } = await setup({ order_type: "orden 911" });
    expect(screen.getByRole("heading", { name: "Café Aurora" })).toHaveFocus();
    expect(document.title).toBe("Café Aurora · #9F3A21B0");
    expect(screen.getByText("911 · Urgente")).toBeInTheDocument();
    expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Diseño");
    expect(await screen.findAllByText("Laura Núñez")).not.toHaveLength(0);
    expect(screen.getByText("Creó la orden")).toBeInTheDocument();
    expect(screen.queryByText("Referencias")).not.toBeInTheDocument();
    expect(button("Copiar el teléfono 809-555-0112")).toBeInTheDocument();
    // The seven steps are in one blue, without the colours of the stages.
    const steps = within(screen.getByRole("list", { name: "Seguimiento de la orden" })).getAllByRole("listitem");
    expect(steps).toHaveLength(7);
    expect(steps.some((item) => item.dataset.stage)).toBe(false);
    fireEvent.click(button("Regresar a las órdenes"));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("marks in red what happened after the delivery date", async () => {
    const { unmount } = await setup({ delivery_date: "2026-12-23" });
    const moment = () => document.querySelector(".op-history time");
    expect(moment()).not.toHaveClass("is-late");
    unmount();
    await setup({ delivery_date: "2026-12-22" });
    expect(moment()).toHaveClass("is-late");
    expect(moment()).toHaveAttribute("title", "Después de la fecha de entrega");
  });

  it("goes to the invoice of a complete order from its only main button", async () => {
    const { onAction, order } = await setup();
    expect(screen.getByText("Lo demás está listo.")).toBeInTheDocument();
    fireEvent.click(mainButton());
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "invoice" }), order);
  });

  it("takes the person to what is missing", async () => {
    await setup({ description: null, preview_image: null });
    expect(screen.getByText("Faltan 2 cosas")).toBeInTheDocument();
    fireEvent.click(button(/^Lo que pidió el cliente ?Falta/));
    expect(work()).toHaveFocus();
    fireEvent.click(button(/^Voucher ?Falta/));
    expect(button("Subir el voucher")).toHaveFocus();
    fireEvent.click(button(/^Archivos/));
    expect(button("archivo sin nombre")).toHaveFocus();
    fireEvent.click(button(/^Factura ?Falta/));
    expect(document.activeElement).toHaveTextContent("Crear factura");
  });

  it("waits for the files that are being saved", async () => {
    mocks.files.isBusy = true;
    await setup();
    expect(mainButton()).toBeDisabled();
    expect(mainButton()).toHaveAttribute("title", "Espera a que terminen de guardarse los archivos");
  });

  it("does not count a file whose person no longer works in the area", async () => {
    mocks.files = { ...mocks.files, items: [{ missing: ["responsible"] }], team: { ...TEAM, status: "ready" } };
    await setup();
    expect(button(/^Archivos ?0 de 1/)).toBeInTheDocument();
  });

  it("does not say that it is ready with a file or a description that could not be saved", async () => {
    mocks.files = { ...mocks.files, items: [{ missing: [], isDirty: true, error: "Sin conexión" }], team: { ...TEAM, status: "ready" } };
    mocks.updateDesignerOrder.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } });
    await setup();
    expect(button(/^Archivos ?0 de 1/)).toBeInTheDocument();
    await write("Otro trabajo");
    await press("Guardar cambios");
    expect(button(/^Lo que pidió el cliente ?Falta/)).toBeInTheDocument();
    expect(screen.getByText("Faltan 2 cosas")).toBeInTheDocument();
  });

  it("puts first why Control de caja returned it", async () => {
    await setup({ return_reason: "Cambia el archivo", returned_to_designer_at: "2026-12-24" });
    expect(screen.getByText("Cambia el archivo")).toBeInTheDocument();
    expect(screen.getByText("Devuelta")).toBeInTheDocument();
    expect(mainButton()).toBeEnabled();
    // Nothing is missing, so the reason is all it says.
    expect(screen.queryByRole("button", { name: /^Lo que pidió/ })).not.toBeInTheDocument();
  });

  it("says which file Producción returned and takes the person to it", async () => {
    await setup({ status: "in_Production", order_production_files: [{ id: "f1", filename: "banner.jpg", public_label: "Banner", url: "r2://x/banner.jpg", production_area_code: "ploteo", problem: "La medida está mal" }] });
    expect(screen.getByRole("heading", { name: "Devolvió un archivo" })).toBeInTheDocument();
    expect(screen.getByText("Banner: La medida está mal")).toBeInTheDocument();
    fireEvent.click(button(/^Archivos ?1 por corregir/));
    expect(button("archivo sin nombre")).toHaveFocus();
  });

  it("shows the images of the client only when there are some", async () => {
    await setup({ reference_images: ["r2://order-docs/logo.png", "r2://order-docs/fachada.png"] });
    fireEvent.click(button("Ver las 2"));
    expect(screen.getByRole("dialog", { name: "Referencias del cliente" })).toHaveTextContent("logo.pngfachada.png");
  });

  it("only shows the work and the voucher after Control de caja has the order, but not the files", async () => {
    await setup({ status: "in_Quote" });
    expect(screen.getByText("Está en Control de caja")).toBeInTheDocument();
    // The work looks the same, but it is only text, and says so.
    expect(noField()).toBe(true);
    expect(screen.getByText("La descripción no se puede editar ahora")).toBeInTheDocument();
    expect(button("Guardar cambios")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Reemplazar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Enviar/ })).not.toBeInTheDocument();
    expect(screen.getByText("Pago pendiente")).toBeInTheDocument();
    expect(screen.getByText("archivos")).toBeInTheDocument();
  });

  it("only shows an order that belongs to someone else", async () => {
    await setup({ designer_id: "otra" });
    expect(noField()).toBe(true);
    expect(button("Guardar cambios")).toBeDisabled();
    expect(screen.queryByText("Todo está listo")).not.toBeInTheDocument();
    expect(screen.getByText("archivos cerrados")).toBeInTheDocument();
  });

  it("starts in the files when the order was opened from there", async () => {
    const scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this.textContent); };
    await setup({}, { startAt: "files" });
    delete Element.prototype.scrollIntoView;
    expect(scrolled).toEqual([expect.stringMatching(/^archivos/)]);
  });
});

describe("work of the order", () => {
  it("is saved with its button", async () => {
    const { onRefresh, onMessage, order } = await setup({ description: null });
    expect(button("Guardar cambios")).toBeDisabled();
    expect(noField()).toBe(false);
    expect(screen.queryByText("La descripción no se puede editar ahora")).not.toBeInTheDocument();
    await write(" Letrero de 60 x 90 ");
    expect(button(/^Lo que pidió el cliente ?Listo/)).toBeInTheDocument();
    fireEvent.blur(work());
    expect(mocks.updateDesignerOrder).not.toHaveBeenCalled();
    await press("Guardar cambios");
    expect(mocks.updateDesignerOrder).toHaveBeenCalledExactlyOnceWith(order, { description: "Letrero de 60 x 90" }, onRefresh, { isAdmin: false });
    expect(onRefresh).toHaveBeenCalledWith(ORDER_ID);
    expect(onMessage).toHaveBeenCalledWith("Cambios guardados");
  });

  it("does not save the same text nor an empty one", async () => {
    await setup();
    await write("Letrero para la entrada ");
    expect(button("Guardar cambios")).toBeDisabled();
    await write("  ");
    expect(button("Guardar cambios")).toBeDisabled();
    expect(button(/^Lo que pidió el cliente ?Falta/)).toBeInTheDocument();
  });

  it("is saved before an action of the order, which gets the order as it is now", async () => {
    const { onAction, onRefresh, order } = await setup();
    const current = { ...order, description: "Otro texto" };
    onRefresh.mockResolvedValue(current);
    await write("Otro texto");
    await act(async () => { fireEvent.click(mainButton()); });
    expect(mocks.updateDesignerOrder).toHaveBeenCalledOnce();
    expect(onAction).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key: "invoice" }), current);
  });

  it("stops the action if it could not be saved", async () => {
    mocks.updateDesignerOrder.mockResolvedValueOnce({ data: null, error: new Error("Failed to fetch") });
    const { onAction } = await setup();
    await write("Otro texto");
    await act(async () => { fireEvent.click(mainButton()); });
    expect(onAction).not.toHaveBeenCalled();
    expect(work()).toHaveFocus();
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });

  it("keeps what was written when someone changed the order first, and is saved when asked again", async () => {
    mocks.updateDesignerOrder.mockResolvedValueOnce({ data: null, error: { message: "ORDER_STALE" } });
    const { onMessage } = await setup();
    await write("Otro texto");
    await press("Guardar cambios");
    expect(screen.getByText(/Alguien cambió esta orden antes que tú/)).toBeInTheDocument();
    expect(work()).toHaveValue("Otro texto");
    expect(onMessage).not.toHaveBeenCalled();
    await press("Guardar cambios");
    expect(mocks.updateDesignerOrder).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Alguien cambió/)).not.toBeInTheDocument();
  });

  it("is saved also when the page is left without pressing the button", async () => {
    const { unmount } = await setup();
    await write("Otro texto");
    await act(async () => unmount());
    expect(mocks.updateDesignerOrder).toHaveBeenCalledExactlyOnceWith(expect.anything(), { description: "Otro texto" }, expect.any(Function), { isAdmin: false });
  });

  it("is not saved twice if the person comes back while it is being saved", async () => {
    let finish;
    mocks.updateDesignerOrder.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { unmount } = await setup();
    await write("Otro texto");
    await act(async () => unmount());
    await setup();
    // Its card, and what the order still needs.
    expect(screen.getAllByText("Guardando…")).toHaveLength(2);
    await act(async () => finish({ data: {}, error: null }));
    expect(mocks.updateDesignerOrder).toHaveBeenCalledOnce();
    expect(screen.queryByText("Guardando…")).not.toBeInTheDocument();
  });

  it("says that it failed to whoever already left, and waits for them with what they wrote", async () => {
    mocks.updateDesignerOrder.mockResolvedValueOnce({ data: null, error: new Error("Failed to fetch") });
    const { unmount, onMessage } = await setup();
    await write("Otro texto");
    await act(async () => unmount());
    expect(onMessage).toHaveBeenCalledWith(expect.stringMatching(/^Café Aurora\. /), "error");
    await setup();
    expect(work()).toHaveValue("Otro texto");
    expect(button("Guardar cambios")).toBeEnabled();
    expect(mocks.updateDesignerOrder).toHaveBeenCalledOnce();
  });
});

describe("closing the tab", () => {
  const closeTab = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it("warns only while something would be lost", async () => {
    await setup();
    expect(closeTab()).toBe(false);
    await write("Otro texto");
    expect(closeTab()).toBe(true);
  });

  it("warns while a file is uploading", async () => {
    mocks.files = { ...mocks.files, isUploading: true, isBusy: true };
    await setup();
    expect(closeTab()).toBe(true);
  });
});

describe("voucher of the order", () => {
  const paste = () => act(async () => { fireEvent.paste(document.body, { clipboardData: { files: [image] } }); });

  it("is saved as soon as it is chosen", async () => {
    const { onMessage, order } = await setup({ preview_image: null });
    await chooseVoucher();
    expect(mocks.uploadVoucher).toHaveBeenCalledWith(ORDER_ID, image, expect.any(Function));
    expect(mocks.updateDesignerOrder).toHaveBeenCalledWith(order, { preview_image: "r2://order-previews/nuevo.png" }, expect.any(Function), { isAdmin: false });
    expect(onMessage).toHaveBeenCalledWith("Voucher guardado");
  });

  it("does not send an image that is not valid, nor changes the order if it could not be uploaded", async () => {
    mocks.validateImage.mockResolvedValueOnce({ isValid: false, error: "La imagen está dañada." });
    await setup({ preview_image: null });
    await chooseVoucher();
    expect(screen.getByText("La imagen está dañada.")).toBeInTheDocument();
    expect(mocks.uploadVoucher).not.toHaveBeenCalled();
    mocks.uploadVoucher.mockRejectedValue(new Error("Failed to fetch"));
    await chooseVoucher();
    expect(screen.queryByText("La imagen está dañada.")).not.toBeInTheDocument();
    expect(mocks.updateDesignerOrder).not.toHaveBeenCalled();
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });

  it("is still on its way when the person comes back to the order", async () => {
    let finish;
    mocks.uploadVoucher.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { unmount } = await setup({ preview_image: null });
    await chooseVoucher();
    unmount();
    await setup({ preview_image: null });
    expect(screen.getByText("voucher.png")).toBeInTheDocument();
    await act(async () => finish("r2://order-previews/nuevo.png"));
    expect(screen.queryByText("voucher.png")).not.toBeInTheDocument();
    expect(mocks.updateDesignerOrder).toHaveBeenCalledOnce();
  });

  it("is replaced with its button", async () => {
    await setup();
    const open = vi.spyOn(voucherZone().querySelector("input"), "click").mockImplementation(() => {});
    fireEvent.click(button("Reemplazar voucher"));
    expect(open).toHaveBeenCalledOnce();
  });

  it("takes what is pasted in the page only while it is missing", async () => {
    const { unmount } = await setup();
    await paste();
    expect(mocks.uploadVoucher).not.toHaveBeenCalled();
    expect(mocks.filesProps.takesPaste).toBe(true);
    unmount();
    await setup({ preview_image: null });
    expect(mocks.filesProps.takesPaste).toBe(false);
    await paste();
    expect(mocks.uploadVoucher).toHaveBeenCalledOnce();
  });

  it("leaves what is pasted to the window that is open over the page", async () => {
    await setup({ preview_image: null });
    const dialog = document.body.appendChild(Object.assign(document.createElement("div"), { role: "dialog" }));
    dialog.setAttribute("role", "dialog");
    await paste();
    await act(async () => { fireEvent.paste(dialog, { clipboardData: { files: [image] } }); });
    dialog.remove();
    expect(mocks.uploadVoucher).not.toHaveBeenCalled();
  });

  it("does not let a file dropped outside open in the browser", async () => {
    await setup({ preview_image: null });
    const wasTaken = !fireEvent.drop(screen.getByRole("heading", { name: "Café Aurora" }), { dataTransfer: { types: ["Files"], files: [image], items: [] } });
    expect(wasTaken).toBe(true);
    expect(mocks.uploadVoucher).not.toHaveBeenCalled();
  });
});
