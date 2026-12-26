import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => Object.fromEntries(["readProductionArea", "listPrinters", "listPrinterWork", "setAreaLeader", "savePrinter"].map((name) => [name, vi.fn()])));
const materials = vi.hoisted(() => Object.fromEntries(["listMaterialsForAdmin", "createMaterial", "updateMaterial", "deleteMaterial"].map((name) => [name, vi.fn()])));
const listActiveProducers = vi.hoisted(() => vi.fn());
const listWorkshopUse = vi.hoisted(() => vi.fn());
vi.mock("../../supabaseClient", () => ({ supabase: {} }));
vi.mock("../services/productionService", () => service);
vi.mock("../services/materialsService", () => materials);
vi.mock("../services/terminationsService", () => ({ listTerminations: vi.fn(), createTermination: vi.fn(), updateTermination: vi.fn(), deleteTermination: vi.fn() }));
vi.mock("../services/profilesService", () => ({ listActiveProducers }));
vi.mock("../services/adminBusinessService", () => ({ listWorkshopUse }));
vi.mock("../hooks/useOrdersRealtimeSync", () => ({ default: vi.fn() }));

import CatalogList from "../components/admin/CatalogList";
import PrinterList from "../components/admin/PrinterList";
import { PRINTERS } from "../test-utils/production-work";

const onMessage = vi.fn();
const area = { code: "ploteo", label: "Ploteo", producer_role: "ploteo_producer", leader_id: "ramiro" };
const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const dialog = () => within(screen.getByRole("dialog"));
const row = (name) => within(screen.getByText(name).closest("[role=row], .ob-row, tr, li, article"));
const open = (part) => act(async () => { render(part); });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  service.readProductionArea.mockResolvedValue({ data: area, error: null });
  service.listPrinters.mockResolvedValue({ data: [...PRINTERS, { id: "vieja", name: "Vieja", print_type: "roland", is_active: false }], error: null });
  service.listPrinterWork.mockResolvedValue({ data: [{ printer_id: "e1" }, { printer_id: "e1" }], error: null });
  service.setAreaLeader.mockResolvedValue({ error: null });
  service.savePrinter.mockResolvedValue({ error: null });
  listActiveProducers.mockResolvedValue({ data: [{ id: "ramiro", name: "Ramiro Peña" }, { id: "milka", name: "Milka Reyes" }], error: null });
  materials.listMaterialsForAdmin.mockResolvedValue({ data: [{ id: "m1", name: "Vinil mate", production_area_code: "ploteo" }, { id: "m2", name: "Banner", production_area_code: "ploteo" }], error: null });
  listWorkshopUse.mockResolvedValue({ data: [{ kind: "material", name: "vinil mate", orders: 3 }], error: null });
});

describe("the printers", () => {
  const openPrinters = () => open(<PrinterList userId="yo" onMessage={onMessage} />);

  it("says what each one has to print now", async () => {
    await openPrinters();
    expect(row("Estándar 1").getByText("2 archivos")).toBeInTheDocument();
    expect(row("Roland").getByText("Libre")).toBeInTheDocument();
    expect(row("Vieja").getByText("Fuera de uso")).toBeInTheDocument();
  });

  it("changes who leads the area, or lets it work without a leader", async () => {
    await openPrinters();
    expect(listActiveProducers).toHaveBeenCalledWith(["ploteo_producer"]);
    await press("Cambiar líder");
    expect(button("Guardar")).toBeDisabled();
    await press(/Milka Reyes/);
    await press("Guardar");
    expect(service.setAreaLeader).toHaveBeenCalledWith("ploteo", "milka");
    expect(onMessage).toHaveBeenCalledWith("Milka Reyes lidera Ploteo");
    await press("Cambiar líder");
    await press(/Nadie/);
    await press("Guardar");
    expect(service.setAreaLeader).toHaveBeenLastCalledWith("ploteo", null);
  });

  it("says it when who led is not active any more", async () => {
    service.readProductionArea.mockResolvedValue({ data: { ...area, leader_id: "quien-se-fue" }, error: null });
    await openPrinters();
    expect(screen.getByText("Quien lideraba Ploteo ya no está activo")).toBeInTheDocument();
    expect(button("Elegir líder")).toBeInTheDocument();
  });

  it("adds a printer with its name and what it prints", async () => {
    await openPrinters();
    await press("Agregar impresora");
    fireEvent.change(dialog().getByLabelText("Nombre"), { target: { value: "  Mimaki " } });
    expect(button("Agregar", dialog())).toBeDisabled();
    await press("Roland", dialog());
    await press("Agregar", dialog());
    expect(service.savePrinter).toHaveBeenCalledWith({ id: undefined, name: "Mimaki", type: "roland", isActive: true });
  });

  it("warns that the work goes back before a printer stops, and keeps the window open if it fails", async () => {
    service.savePrinter.mockResolvedValue({ error: { message: "Ya hay una impresora con ese nombre." } });
    await openPrinters();
    await press("Editar", row("Estándar 1"));
    await press("Fuera de uso", dialog());
    expect(screen.getByText("Lo que espera en esta impresora vuelve a quien reparte.")).toBeInTheDocument();
    await press("Guardar", dialog());
    expect(screen.getByRole("alert")).toHaveTextContent("Ya hay una impresora con ese nombre.");
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("offers to try again when it could not be read", async () => {
    service.listPrinters.mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
    await openPrinters();
    await press("Reintentar");
    expect(screen.getByText("Ramiro Peña")).toBeInTheDocument();
  });
});

describe("the materials", () => {
  const openMaterials = () => open(<CatalogList kind="material" userId="yo" onMessage={onMessage} />);

  it("says how much each one was used, whatever its capitals", async () => {
    await openMaterials();
    expect(row("Vinil mate").getByText("3 órdenes")).toBeInTheDocument();
    expect(row("Banner").getByText("Sin usar")).toBeInTheDocument();
  });

  it("adds one and says when the name is already there", async () => {
    materials.createMaterial.mockResolvedValueOnce({ error: { code: "23505", message: "duplicate key" } }).mockResolvedValueOnce({ error: null });
    await openMaterials();
    await press("Agregar material");
    fireEvent.change(dialog().getByLabelText("Nombre"), { target: { value: " Lona " } });
    await press("Ploteo", dialog());
    await press("Agregar", dialog());
    expect(dialog().getByText("Ya existe un material con ese nombre en esta área.")).toBeInTheDocument();
    await press("Agregar", dialog());
    expect(materials.createMaterial).toHaveBeenLastCalledWith({ name: "Lona", production_area_code: "ploteo" });
    expect(onMessage).toHaveBeenCalledWith("Lona ya se puede elegir");
  });

  it("asks before it removes one", async () => {
    materials.deleteMaterial.mockResolvedValue({ error: null });
    await openMaterials();
    await press("Editar", row("Banner"));
    await press("Eliminar", dialog());
    expect(materials.deleteMaterial).not.toHaveBeenCalled();
    await press("Eliminar", within(screen.getByRole("dialog", { name: "¿Eliminar Banner?" })));
    expect(materials.deleteMaterial).toHaveBeenCalledWith("m2");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
