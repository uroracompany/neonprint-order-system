import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => Object.fromEntries(["listProductionAreas", "listPrinters", "listOpenWork", "setAreaLeader", "savePrinter"].map((name) => [name, vi.fn()])));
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

import AreaList from "../components/admin/AreaList";
import CatalogList from "../components/admin/CatalogList";
import { DTF_PRINTERS, PRINTERS } from "../test-utils/production-work";

const onMessage = vi.fn();
const area = { code: "ploteo", label: "Ploteo", producer_role: "ploteo_producer", leader_id: "ramiro" };
const AREAS = [{ code: "digital", label: "Digital", producer_role: "digital_producer", leader_id: null }, { code: "dtf", label: "DTF", producer_role: "dtf_producer", leader_id: null }, area];
const PEOPLE = [["ramiro", "Ramiro Peña", "ploteo"], ["milka", "Milka Reyes", "ploteo"], ["pedro", "Pedro Solano", "dtf"], ["ana", "Ana Gil", "digital"], ["luis", "Luis Cruz", "digital"]].map(([id, name, code]) => ({ id, name, role: `${code}_producer` }));
const makeWork = (code, file) => ({ production_area_code: code, print_type: null, printer_id: null, assigned_to: null, ...file });
const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const dialog = () => within(screen.getByRole("dialog"));
const row = (name) => within(screen.getByText(name, { selector: "b" }).closest("[role=row], .ob-row, tr, li, article"));
const open = (part) => act(async () => { render(part); });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  service.listProductionAreas.mockResolvedValue({ data: AREAS, error: null });
  service.listPrinters.mockResolvedValue({ data: [...PRINTERS, ...DTF_PRINTERS, { id: "vieja", name: "Vieja", print_type: "roland", is_active: false }], error: null });
  service.listOpenWork.mockResolvedValue({
    data: [makeWork("ploteo", { printer_id: "e1" }), makeWork("ploteo", { printer_id: "e1" }), makeWork("dtf", { print_type: "sticker" }), makeWork("digital", { assigned_to: "ana" })],
    error: null,
  });
  service.setAreaLeader.mockResolvedValue({ error: null });
  service.savePrinter.mockResolvedValue({ error: null });
  listActiveProducers.mockResolvedValue({ data: PEOPLE, error: null });
  materials.listMaterialsForAdmin.mockResolvedValue({ data: [{ id: "m1", name: "Vinil mate", production_area_code: "ploteo" }, { id: "m2", name: "Banner", production_area_code: "ploteo" }], error: null });
  listWorkshopUse.mockResolvedValue({ data: [{ kind: "material", name: "vinil mate", orders: 3 }], error: null });
});

describe("the departments", () => {
  const openAreas = () => open(<AreaList userId="yo" onMessage={onMessage} />);

  it("says what each one has to print now", async () => {
    await openAreas();
    expect(row("Impresora 1").getByText("2 archivos")).toBeInTheDocument();
    expect(row("Roland").getByText("Libre")).toBeInTheDocument();
    expect(row("Vieja").getByText("Fuera de uso")).toBeInTheDocument();
    expect(screen.queryByText("DTF UV")).not.toBeInTheDocument();
  });

  it("says which work is stopped and how much nobody has yet", async () => {
    service.listOpenWork.mockResolvedValue({
      data: [makeWork("ploteo", { printer_id: "e1", stop_reason: "Máquina dañada" }), makeWork("ploteo", { printer_id: "e1" }), makeWork("ploteo", { print_type: "estandar" }), makeWork("digital", { assigned_to: "quien-se-fue" })],
      error: null,
    });
    await openAreas();
    expect(row("Impresora 1").getByText("2 archivos, 1 parado")).toBeInTheDocument();
    expect(screen.getByText("1 archivo sin impresora todavía")).toBeInTheDocument();
    await press("Digital");
    expect(screen.getByText("1 archivo sin persona todavía")).toBeInTheDocument();
    await press("DTF");
    expect(screen.queryByText(/todavía$/)).not.toBeInTheDocument();
  });

  it("shows the printers of DTF, each one with the work of its type", async () => {
    await openAreas();
    await press("DTF");
    expect(screen.getByText("DTF trabaja sin líder")).toBeInTheDocument();
    expect(row("Impresora de stickers").getByText("1 archivo")).toBeInTheDocument();
    expect(row("Impresora textil").getByText("Libre")).toBeInTheDocument();
    expect(screen.queryByText("Roland")).not.toBeInTheDocument();
    await press("Agregar impresora");
    expect(within(dialog().getByRole("group", { name: "¿Qué imprime?" })).getAllByRole("button").map((option) => option.textContent)).toEqual(["Textil", "UV", "Stickers"]);
  });

  it("shows the people of Digital, which has no printers", async () => {
    await openAreas();
    await press("Digital");
    expect(row("Ana Gil").getByText("1 archivo")).toBeInTheDocument();
    expect(row("Luis Cruz").getByText("Libre")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Agregar impresora|Elegir líder|Editar/ })).not.toBeInTheDocument();
  });

  it("changes who leads the area, or lets it work without a leader", async () => {
    await openAreas();
    expect(listActiveProducers).toHaveBeenCalledWith(["digital_producer", "dtf_producer", "ploteo_producer"]);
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
    service.listProductionAreas.mockResolvedValue({ data: [{ ...area, leader_id: "quien-se-fue" }], error: null });
    await openAreas();
    expect(screen.getByText("Quien lideraba Ploteo ya no está activo")).toBeInTheDocument();
    expect(button("Elegir líder")).toBeInTheDocument();
  });

  it("adds a printer with its name and what it prints", async () => {
    await openAreas();
    await press("Agregar impresora");
    fireEvent.change(dialog().getByLabelText("Nombre"), { target: { value: "  Mimaki " } });
    expect(button("Agregar", dialog())).toBeDisabled();
    await press("Roland", dialog());
    await press("Agregar", dialog());
    expect(service.savePrinter).toHaveBeenCalledWith({ id: undefined, name: "Mimaki", type: "roland", isActive: true });
  });

  it("warns that the work goes back before a printer stops, and keeps the window open if it fails", async () => {
    service.savePrinter.mockResolvedValue({ error: { message: "Ya hay una impresora con ese nombre." } });
    await openAreas();
    await press("Editar", row("Impresora 1"));
    await press("Fuera de uso", dialog());
    expect(screen.getByText("Lo que espera en esta impresora vuelve a quien reparte.")).toBeInTheDocument();
    await press("Guardar", dialog());
    expect(screen.getByRole("alert")).toHaveTextContent("Ya hay una impresora con ese nombre.");
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("offers to try again when it could not be read", async () => {
    service.listPrinters.mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
    await openAreas();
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
