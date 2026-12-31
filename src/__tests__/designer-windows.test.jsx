import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), createMaterial: vi.fn(), listMaterialAreas: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { supabaseUrl: "https://proyecto.example", rpc: mocks.rpc } }));
vi.mock("../utils/uploadOrderAsset", async (original) => ({ ...await original(), uploadOrderAsset: mocks.upload }));
vi.mock("../utils/imageValidation", async (original) => ({
  ...await original(),
  validateImage: async (file) => (file.name.startsWith("mala") ? { isValid: false, error: "La imagen está dañada." } : { isValid: true }),
}));
vi.mock("../services/materialsService", () => ({ createMaterial: mocks.createMaterial, listMaterialAreas: mocks.listMaterialAreas }));
vi.mock("../components/orders/OrderFileThumbnail", () => ({ default: ({ url }) => <i>{url}</i> }));

import DesignerOrderWindow from "../components/designer/DesignerOrderWindow";
import MaterialWindow from "../components/materials/MaterialWindow";
import ReturnOrderWindow from "../components/orders/ReturnOrderWindow";
import ReturnToCashierWindow from "../components/orders/ReturnToCashierWindow";
import { ME, makeDesignerOrder } from "../test-utils/designer-orders";

const clients = [{ id: "c1", name: "Café Aurora", phone: "809-555-0112" }, { id: "c2", name: "Hotel Marea", phone: "809-555-0199" }];
const image = (name = "voucher.png") => new File(["x"], name, { type: "image/png", lastModified: 1 });
const button = (name) => screen.getByRole("button", { name });
const work = () => screen.getByRole("textbox", { name: "Trabajo" });
const picker = (label) => screen.getByRole("group", { name: label }).querySelector('input[type="file"]');
const choose = (input, ...files) => act(async () => { fireEvent.change(input, { target: { files } }); });
const press = (name) => act(async () => { fireEvent.click(button(name)); });

beforeEach(() => {
  vi.resetAllMocks();
  globalThis.URL.createObjectURL = vi.fn(() => "blob:imagen");
  globalThis.URL.revokeObjectURL = vi.fn();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.rpc.mockResolvedValue({ data: { id: "nueva" }, error: null });
  mocks.upload.mockResolvedValue("r2://order-previews/nuevo.png");
});

function openForm(props = {}) {
  const spies = { onClose: vi.fn(), onSaved: vi.fn(), onReload: vi.fn(), onClientSaved: vi.fn(), onClientSearch: vi.fn(async () => []) };
  render(<DesignerOrderWindow userId={ME} clients={clients} recentClientIds={[]} {...spies} {...props} />);
  return spies;
}

describe("new order of Diseño", () => {
  it("asks for the client, the work and the voucher before creating it", async () => {
    const { onSaved } = openForm();
    expect(screen.queryByRole("textbox", { name: "Trabajo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear orden" })).not.toBeInTheDocument();
    fireEvent.click(button(/Café Aurora/));
    expect(screen.getByRole("group", { name: "Prioridad" })).toHaveFocus();
    expect(button("Normal")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Falta el trabajo y el voucher")).toBeInTheDocument();
    expect(button("Crear orden")).toBeDisabled();
    fireEvent.change(work(), { target: { value: "Letrero" } });
    expect(screen.getByText("Falta el voucher")).toBeInTheDocument();
    await choose(picker("Voucher"), image());
    await press("Crear orden");
    expect(mocks.rpc).toHaveBeenCalledWith("designer_create_order_with_voucher", expect.objectContaining({
      p_order: expect.objectContaining({ client_id: "c1", description: "Letrero", order_type: "orden normal", delivery_date: null }),
    }));
    expect(onSaved).toHaveBeenCalledWith({ id: "nueva" });
  });

  it("finishes the same order when it is tried again, without uploading the voucher twice", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    const { onSaved } = openForm({ initialClient: clients[0] });
    fireEvent.change(work(), { target: { value: "Letrero" } });
    await choose(picker("Voucher"), image());
    await press("Crear orden");
    expect(onSaved).not.toHaveBeenCalled();
    expect(work()).toHaveValue("Letrero");
    await press("Crear orden");
    const keys = mocks.rpc.mock.calls.map(([, args]) => args.p_idempotency_key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("uploads the voucher again when the one of an earlier try waited too long", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "La reserva del archivo previo no es válida o expiró" } });
    const { onSaved } = openForm({ initialClient: clients[0] });
    fireEvent.change(work(), { target: { value: "Letrero" } });
    await choose(picker("Voucher"), image());
    await press("Crear orden");
    expect(mocks.upload).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith({ id: "nueva" });
  });

  it("does not take a damaged image", async () => {
    openForm({ initialClient: clients[0] });
    await choose(picker("Voucher"), image("mala.png"));
    expect(screen.getByText("La imagen está dañada.")).toBeInTheDocument();
    expect(button("Crear orden")).toBeDisabled();
  });

  it("keeps what was filled in while another client is chosen", () => {
    openForm({ initialClient: clients[0] });
    fireEvent.change(work(), { target: { value: "Letrero" } });
    fireEvent.click(button("Cambiar"));
    expect(screen.queryByRole("textbox", { name: "Trabajo" })).not.toBeInTheDocument();
    fireEvent.click(button(/Hotel Marea/));
    expect(work()).toHaveValue("Letrero");
  });

  it("closes at once with the X, also with something written", () => {
    const { onClose } = openForm({ initialClient: clients[0] });
    fireEvent.change(work(), { target: { value: "Letrero" } });
    fireEvent.click(button("Cerrar"));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByText(/¿Salir sin/)).not.toBeInTheDocument();
  });

  it("closes with a click outside only while it is empty", () => {
    const { onClose } = openForm();
    const clickOutside = () => {
      const backdrop = screen.getByRole("dialog").parentElement;
      fireEvent.pointerDown(backdrop);
      fireEvent.click(backdrop);
    };
    const search = screen.getByRole("searchbox", { name: "Buscar cliente" });
    fireEvent.change(search, { target: { value: "Hotel" } });
    clickOutside();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(search, { target: { value: "" } });
    clickOutside();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("editing an order in Diseño", () => {
  const order = makeDesignerOrder({ reference_images: ["r2://order-docs/ref-1.png"] });
  const sent = (call = 0) => mocks.rpc.mock.calls[call][1];

  it("sends only what changed", async () => {
    openForm({ order });
    expect(button("Guardar cambios")).toBeDisabled();
    fireEvent.change(work(), { target: { value: "Otro trabajo" } });
    await press("Guardar cambios");
    expect(sent().p_changes).toEqual({ client_id: "c1", description: "Otro trabajo" });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("changes the voucher, and leaves alone the images the client sent", async () => {
    openForm({ order });
    expect(screen.queryByText(/Referencias del cliente/)).not.toBeInTheDocument();
    await choose(picker("Voucher"), image("otro.png"));
    await press("Guardar cambios");
    expect(sent().p_changes).toEqual({ client_id: "c1", preview_image: "r2://order-previews/nuevo.png" });
  });

  it("shows the new version when someone changed the same thing, and saves over it if asked again", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "ORDER_STALE" } });
    const { onReload, onSaved } = openForm({ order });
    onReload.mockResolvedValue({ ...order, updated_at: "nueva", description: "De otra persona" });
    fireEvent.change(work(), { target: { value: "Mi texto" } });
    await press("Guardar cambios");
    expect(screen.getByText(/Alguien cambió esta orden antes que tú/)).toBeInTheDocument();
    expect(work()).toHaveValue("Mi texto");
    expect(onSaved).not.toHaveBeenCalled();
    await press("Guardar cambios");
    expect(sent(1).p_expected_updated_at).toBe("nueva");
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("asks before losing the changes", () => {
    const { onClose } = openForm({ order });
    fireEvent.change(work(), { target: { value: "Otro trabajo" } });
    fireEvent.click(button("Cerrar"));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("¿Salir sin guardar los cambios?")).toBeInTheDocument();
    fireEvent.click(button("Salir"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes at once when nothing changed", () => {
    const { onClose } = openForm({ order });
    fireEvent.keyDown(work(), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("sending an order back", () => {
  const spies = () => ({ onClose: vi.fn(), onConfirm: vi.fn() });

  it("names who receives it: its designer or, without one, whoever created it", () => {
    const props = spies();
    const { rerender } = render(<ReturnOrderWindow order={makeDesignerOrder()} {...props} />);
    expect(button("Devolver a Diseño")).toBeDisabled();
    rerender(<ReturnOrderWindow order={makeDesignerOrder({ order_design_type: "EXTERNAL_DESING", designer_id: null })} {...props} />);
    expect(button("Devolver a quien la creó")).toBeDisabled();
    fireEvent.click(button("Falta la medida"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " Falta la medida del fondo " } });
    fireEvent.click(button("Devolver a quien la creó"));
    expect(props.onConfirm).toHaveBeenCalledWith("Falta la medida del fondo");
  });

  it("asks for a longer reason where it is required", () => {
    render(<ReturnOrderWindow order={makeDesignerOrder()} minLength={10} {...spies()} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "corto" } });
    expect(button("Devolver a Diseño")).toBeDisabled();
    expect(screen.getByText("Escribe al menos 10 caracteres.")).toBeInTheDocument();
  });

  it("cannot be closed or sent twice while it is being saved", () => {
    const props = spies();
    render(<ReturnToCashierWindow order={makeDesignerOrder()} handoff={{ id: "h1", cashier_name: "Julia", return_reason: "Cambia el archivo" }} busy {...props} />);
    expect(button("Regresando…")).toBeDisabled();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(props.onClose).not.toHaveBeenCalled();
  });
});

describe("new material", () => {
  const areas = [{ code: "digital", label: "Gran formato" }, { code: "dtf", label: "DTF textil" }];
  const open = async () => {
    const spies = { onClose: vi.fn(), onDone: vi.fn() };
    await act(async () => { render(<MaterialWindow {...spies} />); });
    return spies;
  };

  it("needs a name and the area that uses it", async () => {
    mocks.listMaterialAreas.mockResolvedValue({ data: areas, error: null });
    mocks.createMaterial.mockResolvedValue({ data: {}, error: null });
    const { onDone } = await open();
    fireEvent.change(screen.getByLabelText("Nombre del material"), { target: { value: " Vinil mate " } });
    expect(button("Guardar material")).toBeDisabled();
    fireEvent.click(button("Gran formato"));
    await press("Guardar material");
    expect(mocks.createMaterial).toHaveBeenCalledWith({ name: "Vinil mate", production_area_code: "digital" });
    expect(onDone).toHaveBeenCalledWith("Vinil mate");
  });

  it.each([["23505", /Ya existe un material/], ["42501", /No tienes permiso/]])("explains the refusal %s and keeps what was written", async (code, text) => {
    mocks.listMaterialAreas.mockResolvedValue({ data: areas, error: null });
    mocks.createMaterial.mockResolvedValue({ data: null, error: { code, message: "duplicate key" } });
    const { onDone } = await open();
    fireEvent.change(screen.getByLabelText("Nombre del material"), { target: { value: "Vinil mate" } });
    fireEvent.click(button("DTF textil"));
    await press("Guardar material");
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre del material")).toHaveValue("Vinil mate");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("offers to load the areas again", async () => {
    mocks.listMaterialAreas.mockResolvedValueOnce({ data: null, error: { message: "sin red" } }).mockResolvedValue({ data: areas, error: null });
    await open();
    await press("Reintentar");
    await waitFor(() => expect(button("Gran formato")).toBeInTheDocument());
  });
});
