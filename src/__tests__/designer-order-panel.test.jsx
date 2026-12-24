import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ updateDesignerOrder: vi.fn(), uploadVoucher: vi.fn(), validateImage: vi.fn(), files: null }));
vi.mock("../../supabaseClient", () => ({ supabase: { supabaseUrl: "https://proyecto.example" } }));
vi.mock("../services/designerOrdersService", () => ({ updateDesignerOrder: mocks.updateDesignerOrder, uploadVoucher: mocks.uploadVoucher }));
vi.mock("../services/profilesService", () => ({ getProfileName: async () => ({ data: { name: "Laura Núñez" }, error: null }) }));
vi.mock("../hooks/useDesignerFiles", () => ({ useDesignerFiles: () => mocks.files }));
vi.mock("../hooks/useOrderParticipation", () => ({ useOrderParticipation: () => ({ timeline: [], loading: false, error: null }) }));
vi.mock("../components/orders/OrderVoucherPreview", () => ({ default: ({ extraAction }) => <div>voucher guardado{extraAction}</div> }));
vi.mock("../components/designer/DesignerOrderFiles", () => ({ default: ({ editable }) => <p>{editable ? "archivos" : "archivos cerrados"}</p> }));
vi.mock("../utils/imageValidation", async (original) => ({ ...await original(), validateImage: mocks.validateImage }));

import DesignerOrderPanel from "../components/designer/DesignerOrderPanel";
import { ME, ORDER_ID, TEAM, makeDesignerOrder } from "../test-utils/designer-orders";

const image = new File(["x"], "voucher.png", { type: "image/png" });
const button = (name) => screen.getByRole("button", { name });
const link = (name) => screen.getByRole("tab", { name });
const chooseVoucher = () => act(async () => { fireEvent.change(screen.getByRole("group", { name: "Subir el voucher" }).querySelector("input"), { target: { files: [image] } }); });
const work = () => screen.getByRole("textbox", { name: "Descripción del trabajo" });

async function setup(order = {}, props = {}) {
  const spies = { onClose: vi.fn(), onAction: vi.fn(), onRefresh: vi.fn(async () => null), onSaved: vi.fn(), onAcknowledgeReview: vi.fn() };
  const value = makeDesignerOrder(order);
  await act(async () => { render(<DesignerOrderPanel order={value} actorId={ME} returns={[]} {...spies} {...props} />); });
  return { ...spies, order: value };
}

beforeEach(() => {
  vi.resetAllMocks();
  globalThis.URL.createObjectURL = vi.fn(() => "blob:voucher");
  globalThis.URL.revokeObjectURL = vi.fn();
  mocks.files = { items: [], team: { ...TEAM, status: "loading" }, isBusy: false, hasUnsaved: false, isUploading: false };
  mocks.updateDesignerOrder.mockResolvedValue({ data: {}, error: null });
  mocks.uploadVoucher.mockResolvedValue("r2://order-previews/nuevo.png");
  mocks.validateImage.mockResolvedValue({ isValid: true });
});

describe("open order of Diseño", () => {
  it("sends a complete order from its only main button", async () => {
    const { onAction, order } = await setup();
    expect(screen.getByText("Todo listo para enviarla a Caja")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Enviar a Caja" }).at(-1));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "send_to_quote" }), order);
    expect(await screen.findByText("Laura Núñez, de Ventas")).toBeInTheDocument();
  });

  it("takes the person to what is missing", async () => {
    await setup({ description: null, preview_image: null });
    expect(button(/Descripción ?\(falta\)/)).toBeInTheDocument();
    fireEvent.click(button(/Descripción ?\(falta\)/));
    expect(work()).toHaveFocus();
    fireEvent.click(button(/Voucher ?\(falta\)/));
    expect(button("Subir el voucher")).toHaveFocus();
    expect(screen.getByText("Lista para pegar")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Enviar a Caja/ }).at(-1)).toBeDisabled();
  });

  it("waits for the files that are being saved", async () => {
    mocks.files.isBusy = true;
    await setup();
    const send = screen.getAllByRole("button", { name: /Enviar a Caja/ }).at(-1);
    expect(send).toBeDisabled();
    expect(send).toHaveAttribute("title", "Espera a que terminen de guardarse los archivos");
  });

  it("does not count a file whose person no longer works in the area", async () => {
    mocks.files = { ...mocks.files, items: [{ missing: ["responsible"] }], team: { ...TEAM, status: "ready" } };
    await setup();
    expect(button(/Archivos 0 de 1 ?\(falta\)/)).toBeInTheDocument();
  });

  it("saves the description in the same place", async () => {
    const { onSaved, onRefresh, order } = await setup({ description: null });
    expect(button("Guardar descripción")).toBeDisabled();
    fireEvent.change(work(), { target: { value: " Letrero de 60 x 90 " } });
    await act(async () => { fireEvent.click(button("Guardar descripción")); });
    expect(mocks.updateDesignerOrder).toHaveBeenCalledWith(order, { description: "Letrero de 60 x 90" }, onRefresh);
    expect(onRefresh).toHaveBeenCalledWith(ORDER_ID);
    expect(onSaved).toHaveBeenCalledWith("Descripción guardada");
  });

  it("keeps what was written when someone changed the order first", async () => {
    mocks.updateDesignerOrder.mockResolvedValue({ data: null, error: { message: "ORDER_STALE" } });
    const { onSaved } = await setup();
    fireEvent.click(screen.getAllByRole("button", { name: "Cambiar" })[0]);
    fireEvent.change(work(), { target: { value: "Otro texto" } });
    await act(async () => { fireEvent.click(button("Guardar descripción")); });
    expect(screen.getByText(/Alguien cambió esta orden antes que tú/)).toBeInTheDocument();
    expect(work()).toHaveValue("Otro texto");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("saves the voucher as soon as it is chosen", async () => {
    const { onSaved, order } = await setup({ preview_image: null });
    await chooseVoucher();
    expect(mocks.uploadVoucher).toHaveBeenCalledWith(ORDER_ID, image, expect.any(Function));
    expect(mocks.updateDesignerOrder).toHaveBeenCalledWith(order, { preview_image: "r2://order-previews/nuevo.png" }, expect.any(Function));
    expect(onSaved).toHaveBeenCalledWith("Voucher guardado");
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

  it("asks before losing what was written, but not when nothing changed", async () => {
    const { onClose } = await setup();
    fireEvent.click(screen.getAllByRole("button", { name: "Cambiar" })[0]);
    fireEvent.change(work(), { target: { value: "Otro texto" } });
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(button("Seguir aquí"));
    fireEvent.change(work(), { target: { value: "Letrero para la entrada" } });
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("warns that the files are still uploading", async () => {
    mocks.files = { ...mocks.files, isUploading: true, isBusy: true };
    const { onClose } = await setup();
    fireEvent.click(button(/^Cerrar/));
    expect(screen.getByText(/Hay archivos subiendo/)).toBeInTheDocument();
    fireEvent.click(button("Salir"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes the description and the voucher after Caja has the order, but not the files", async () => {
    await setup({ status: "in_Quote" });
    expect(screen.queryByRole("button", { name: "Cambiar" })).not.toBeInTheDocument();
    fireEvent.click(link(/^Archivos/));
    expect(screen.getByText("archivos")).toBeInTheDocument();
  });

  it("only shows an order that belongs to someone else", async () => {
    await setup({ designer_id: "otra" });
    expect(screen.queryByRole("button", { name: "Cambiar" })).not.toBeInTheDocument();
    fireEvent.click(link(/^Archivos/));
    expect(screen.getByText("archivos cerrados")).toBeInTheDocument();
  });

  it("starts in the information, and its links open each page without losing what was written", async () => {
    await setup({ description: null });
    expect(link("Información")).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("archivos")).not.toBeInTheDocument();
    fireEvent.change(work(), { target: { value: "Letrero" } });
    fireEvent.keyDown(link("Información"), { key: "ArrowRight" });
    expect(link(/^Archivos/)).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("archivos");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(link("Información"));
    expect(work()).toHaveValue("Letrero");
  });

  it("starts in the files when the order was opened from there", async () => {
    await setup({}, { startAt: "files" });
    expect(screen.getByText("archivos")).toBeInTheDocument();
  });

  it("goes to the files from what is missing", async () => {
    mocks.files = { ...mocks.files, items: [{ missing: ["responsible"] }], team: { ...TEAM, status: "ready" } };
    await setup();
    expect(link("Archivos 0 de 1")).toBeInTheDocument();
    fireEvent.click(button(/Archivos 0 de 1 ?\(falta\)/));
    expect(link(/^Archivos/)).toHaveAttribute("aria-selected", "true");
  });

  it("takes for the voucher what is pasted in the information, not in the files", async () => {
    await setup();
    const paste = () => act(async () => { fireEvent.paste(screen.getByRole("dialog"), { clipboardData: { files: [image] } }); });
    fireEvent.click(link(/^Archivos/));
    await paste();
    expect(mocks.uploadVoucher).not.toHaveBeenCalled();
    fireEvent.click(link("Información"));
    await paste();
    expect(mocks.uploadVoucher).toHaveBeenCalledOnce();
  });
});
