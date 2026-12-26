import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const service = vi.hoisted(() => Object.fromEntries(["readProductionArea", "listPrinters", "setAreaLeader", "savePrinter"].map((name) => [name, vi.fn()])));
const listActiveProducers = vi.hoisted(() => vi.fn());
vi.mock("../services/productionService", () => service);
vi.mock("../services/profilesService", () => ({ listActiveProducers }));

import AdminProductionModule from "../components/admin-production/AdminProductionModule";
import { PRINTERS } from "../test-utils/production-work";

const onMessage = vi.fn();
const area = { code: "ploteo", label: "Ploteo", producer_role: "ploteo_producer", leader_id: "ramiro" };
const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const open = () => act(async () => { render(<AdminProductionModule onMessage={onMessage} />); });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  service.readProductionArea.mockResolvedValue({ data: area, error: null });
  service.listPrinters.mockResolvedValue({ data: [...PRINTERS, { id: "vieja", name: "Vieja", print_type: "roland", is_active: false }], error: null });
  service.setAreaLeader.mockResolvedValue({ error: null });
  service.savePrinter.mockResolvedValue({ error: null });
  listActiveProducers.mockResolvedValue({ data: [{ id: "ramiro", name: "Ramiro Peña" }, { id: "milka", name: "Milka Reyes" }], error: null });
});

it("changes who leads the area", async () => {
  await open();
  expect(listActiveProducers).toHaveBeenCalledWith(["ploteo_producer"]);
  await press("Cambiar líder");
  expect(button("Guardar")).toBeDisabled();
  await press(/Milka Reyes/);
  await press("Guardar");
  expect(service.setAreaLeader).toHaveBeenCalledWith("ploteo", "milka");
  expect(onMessage).toHaveBeenCalledWith("success", "Milka Reyes lidera Ploteo");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("lets the area work without a leader", async () => {
  await open();
  await press("Cambiar líder");
  await press(/Nadie/);
  await press("Guardar");
  expect(service.setAreaLeader).toHaveBeenCalledWith("ploteo", null);
});

it("says it when who led is not active any more", async () => {
  service.readProductionArea.mockResolvedValue({ data: { ...area, leader_id: "quien-se-fue" }, error: null });
  await open();
  expect(screen.getByText("Quien lideraba ya no está activo")).toBeInTheDocument();
  expect(button("Elegir líder")).toBeInTheDocument();
});

it("adds a printer with its name and what it prints", async () => {
  await open();
  expect(screen.getByText("3 en uso")).toBeInTheDocument();
  await press("Agregar impresora");
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "  Mimaki " } });
  expect(dialog.getByRole("button", { name: "Agregar" })).toBeDisabled();
  await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Roland" })); });
  await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Agregar" })); });
  expect(service.savePrinter).toHaveBeenCalledWith({ id: undefined, name: "Mimaki", type: "roland", isActive: true });
});

it("warns that the work goes back before a printer stops, and keeps the window open if it fails", async () => {
  service.savePrinter.mockResolvedValue({ error: { message: "Ya hay una impresora con ese nombre." } });
  await open();
  await press("Editar Estándar 1");
  await press("Fuera de uso");
  expect(screen.getByText("Lo que espera en esta impresora vuelve a quien reparte.")).toBeInTheDocument();
  await press("Guardar");
  expect(screen.getByRole("alert")).toHaveTextContent("Ya hay una impresora con ese nombre.");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(onMessage).not.toHaveBeenCalled();
});

it("offers to try again when it could not be read", async () => {
  service.listPrinters.mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
  await open();
  await press("Reintentar");
  expect(screen.getByText("Ramiro Peña")).toBeInTheDocument();
});
