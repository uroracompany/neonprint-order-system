import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const readTeamProductivity = vi.hoisted(() => vi.fn());
vi.mock("../../supabaseClient", () => ({ supabase: {} }));
vi.mock("../services/adminBusinessService", () => ({ readTeamProductivity }));
vi.mock("../services/adminPeopleService", () => ({ listEmployees: vi.fn() }));
vi.mock("../utils/serverTime", async (load) => ({ ...await load(), getNow: () => new Date("2026-12-26T18:00:00Z") }));

import AdminTeam from "../components/admin/AdminTeam";
import { NEW_TEAM, TEAM } from "../test-utils/team-productivity";

const press = (name, where = screen) => act(async () => { fireEvent.click(where.getByRole("button", { name })); });
const panel = (name) => within(screen.getByRole("region", { name }));
const open = async (data = TEAM) => {
  readTeamProductivity.mockResolvedValue({ data, error: null });
  await act(async () => { render(<AdminTeam userId="yo" tab="productivity" onTab={vi.fn()} onMessage={vi.fn()} />); });
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("Productividad", () => {
  it("compares the departments of the month, and opens one", async () => {
    await open();
    expect(readTeamProductivity).toHaveBeenCalledWith({ from: "2026-12-01", to: "2027-01-01", before: "2026-11-01" });
    expect(panel("Los departamentos").getAllByRole("article")[0]).toHaveTextContent("100 órdenes");
    expect(panel("Tiempo parado").getByText("Máquina dañada")).toBeInTheDocument();
    await press("Producción", panel("Los departamentos"));
    expect(screen.getByText("Archivos terminados")).toBeInTheDocument();
  });

  it("orders the printers by what they print, generate or work", async () => {
    await open();
    const printers = panel("Impresoras");
    const first = () => printers.getAllByRole("listitem")[0];
    expect(first()).toHaveTextContent("Impresora 1");
    expect(printers.getByText(/La que más imprime/)).toHaveTextContent("La que más imprime es Impresora 1; la que menos, Impresora 3.");
    await press("Genera", printers);
    expect(first()).toHaveTextContent("Roland");
    expect(printers.getByText(/es una estimación/)).toBeInTheDocument();
  });

  it("always draws what each department did, whatever period is chosen", async () => {
    await open();
    const ventas = () => within(panel("Los departamentos").getAllByRole("article")[0]).getByRole("img");
    expect(ventas()).toHaveAccessibleName(/^Ventas: Julio 2026, 58; .*Diciembre 2026, 100$/);
    await press("Semana");
    expect(ventas()).toHaveAccessibleName(/^Ventas: Lunes 21 de diciembre, 5; /);
  });

  it("shows how the work is divided, and says when no printer stopped", async () => {
    await open({ ...TEAM, printers: TEAM.printers.map((printer) => ({ ...printer, now: { ...printer.now, stopped: 0 } })) });
    expect(panel("Áreas").getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Ploteo123 archivos", "Digital40 archivos"]);
    expect(panel("Tiempo parado").getByText("Ninguna impresora se paró")).toBeInTheDocument();
    await press("Entrega", within(screen.getByRole("group", { name: "Departamento" })));
    expect(panel("A tiempo").getByText("93%")).toBeInTheDocument();
  });

  it("opens a person beside the average of their department", async () => {
    await open();
    await press("Ventas", within(screen.getByRole("group", { name: "Departamento" })));
    await press(/^Carla Ruiz/, panel("Persona por persona"));
    const person = within(screen.getByRole("dialog"));
    expect(person.getByText("En Ventas: RD$ 200,000")).toBeInTheDocument();
    expect(person.getByText("Órdenes, mes a mes")).toBeInTheDocument();
  });

  it("reads another period when it is chosen", async () => {
    await open();
    await press("Semana");
    expect(readTeamProductivity).toHaveBeenLastCalledWith({ from: "2026-12-21", to: "2026-12-28", before: "2026-12-14" });
    await press("Periodo anterior");
    expect(readTeamProductivity).toHaveBeenLastCalledWith({ from: "2026-12-14", to: "2026-12-21", before: "2026-12-07" });
  });

  it("in the first days it says what is missing, not zeros or percents", async () => {
    await open(NEW_TEAM);
    expect(panel("Impresoras").getByText(/Ninguna impresora ha terminado/)).toBeInTheDocument();
    expect(screen.queryByText(/Contra el mes anterior/)).not.toBeInTheDocument();
    await press("Diseño", within(screen.getByRole("group", { name: "Departamento" })));
    expect(panel("Día a día").getByText(/para verlo mes a mes/)).toHaveTextContent("Faltan 2 meses para verlo mes a mes.");
  });

  it("lets try again when the numbers cannot be read", async () => {
    await open();
    readTeamProductivity.mockResolvedValue({ data: null, error: { message: "sin red" } });
    await press("Año");
    expect(screen.getByText("No pudimos cargar los números")).toBeInTheDocument();
    readTeamProductivity.mockResolvedValue({ data: TEAM, error: null });
    await press("Reintentar");
    expect(panel("Los departamentos").getAllByRole("article")).toHaveLength(6);
  });
});
