import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), numbers: null, problem: null }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc, from: vi.fn() } }));
vi.mock("../utils/serverTime", () => ({ getNow: () => new Date("2026-12-16T16:00:00Z") }));

import Analytics from "../components/analytics/Analytics";
import LineChart from "../components/charts/LineChart";
import { COSTS, makeAnalytics, makeFewAnalytics, makeNewAnalytics } from "../test-utils/business-analytics";

const onGo = vi.fn();
const onMessage = vi.fn();
const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const open = () => act(async () => { render(<Analytics onGo={onGo} onMessage={onMessage} />); });
const part = (name) => press(name, within(screen.getByRole("group", { name: "Qué ver" })));
const write = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.numbers = makeAnalytics();
  mocks.problem = null;
  mocks.rpc.mockImplementation(async (name) => (name === "admin_business_analytics" ? { data: mocks.problem ? null : mocks.numbers, error: mocks.problem } : { data: null, error: null }));
});

describe("Analítica", () => {
  it("opens with how the company is, and each sign leads to its numbers", async () => {
    await open();
    expect(mocks.rpc).toHaveBeenCalledWith("admin_business_analytics", { p_from: "2026-12-01", p_to: "2027-01-01", p_before: "2026-11-01" });
    expect(screen.getByRole("heading", { level: 2, name: /El negocio crece/ })).toBeInTheDocument();
    await press(/^Puntualidad/);
    expect(button("Operación")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Cuello de botella")).toBeInTheDocument();
  });

  it("moves in the time, and never after today", async () => {
    await open();
    expect(button("Periodo siguiente")).toBeDisabled();
    await press("Trimestre");
    expect(mocks.rpc).toHaveBeenLastCalledWith("admin_business_analytics", { p_from: "2026-10-01", p_to: "2027-01-01", p_before: "2026-07-01" });
    await press("Periodo anterior");
    expect(mocks.rpc).toHaveBeenLastCalledWith("admin_business_analytics", { p_from: "2026-07-01", p_to: "2026-10-01", p_before: "2026-04-01" });
    expect(screen.getAllByText("Trimestre 3, 2026")[0]).toBeInTheDocument();
    await press("Semana");
    expect(screen.getAllByText("14 dic al 19 dic")[0]).toBeInTheDocument();
  });

  it("asks for the costs, saves them and then says what is left", async () => {
    await open();
    await part("Dinero");
    expect(screen.queryByText("Ganancia estimada")).toBeNull();
    await press("Escribir los gastos");
    expect(button("Guardar gastos")).toBeDisabled();
    write("Nómina", "100,000");
    write("Local", "40,000");
    write("Luz e internet", "quince");
    write(/cuánto se va en materiales/, "40");
    expect(button("Guardar gastos")).toBeDisabled();
    write("Luz e internet", "15,000");
    mocks.numbers = makeAnalytics({ costs: [COSTS] });
    await press("Guardar gastos");
    expect(mocks.rpc).toHaveBeenCalledWith("admin_set_business_costs", { p_payroll: 100000, p_rent: 40000, p_power: 15000, p_other: 0, p_materials_share: 0.4 });
    expect(onMessage).toHaveBeenCalledWith("Gastos guardados");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Ganancia estimada")).toBeInTheDocument();
    expect(screen.getByText(/Lo pasaste el 16 de diciembre/)).toBeInTheDocument();
  });

  it("keeps the window open when the costs could not be saved", async () => {
    await open();
    await part("Dinero");
    await press("Escribir los gastos");
    write("Nómina", "100,000");
    write(/cuánto se va en materiales/, "40");
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "network" } });
    await press("Guardar gastos");
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toBeInTheDocument();
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("leads to the clients that are being lost", async () => {
    await open();
    await part("Clientes");
    expect(screen.getByText(/Es mucho: si uno se va, se nota/)).toBeInTheDocument();
    await press("Ver quiénes son");
    expect(onGo).toHaveBeenCalledWith({ tab: "clients", filter: "gone" });
  });

  it("shows what would happen with more orders", async () => {
    mocks.numbers = makeAnalytics({ costs: [COSTS] });
    await open();
    await part("Proyección");
    expect(screen.queryByRole("group", { name: "Periodo" })).toBeNull();
    const [orders] = screen.getAllByRole("slider");
    fireEvent.change(orders, { target: { value: Number(orders.value) + 50 } });
    expect(screen.getByText("RD$ 100,000 más")).toBeInTheDocument();
    expect(screen.getByText("RD$ 60,000 más")).toBeInTheDocument();
    await press("Volver a lo de ahora");
    expect(screen.getAllByText("Igual que ahora")).toHaveLength(2);
  });

  it("a shop that begins sees how much is missing, in every part", async () => {
    mocks.numbers = makeNewAnalytics();
    await open();
    expect(screen.getByText("Tu negocio empieza a contarse")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Facturado" })).toBeNull();
    await part("Dinero");
    await press("Ir a Facturas");
    expect(onGo).toHaveBeenCalledWith({ tab: "invoices" });
    await part("Operación");
    expect(screen.getByText("6 de 42 días guardados")).toBeInTheDocument();
    await part("Clientes");
    expect(screen.getAllByText("6 de 60 días guardados")).toHaveLength(2);
    await part("Proyección");
    expect(screen.getByText("0 de 180 días guardados")).toBeInTheDocument();
  });

  it("with only a few orders says what there is, without percents or averages", async () => {
    mocks.numbers = makeFewAnalytics();
    await open();
    expect(screen.queryByText(/%/)).toBeNull();
    await part("Dinero");
    expect(screen.getByText("Nadie te debe")).toBeInTheDocument();
    expect(screen.getByText(/Cobraste lo mismo que vendiste/)).toBeInTheDocument();
    expect(screen.getByText(/Entran/)).toBeInTheDocument();
    await part("Operación");
    expect(screen.getByText("2 de 2")).toBeInTheDocument();
    expect(screen.getByText("6 de 30 órdenes guardadas")).toBeInTheDocument();
    expect(screen.getByText("7 de 30 archivos en 6 meses")).toBeInTheDocument();
    await part("Clientes");
    expect(screen.getByText(/La mayoría de las órdenes todavía no tiene factura/)).toBeInTheDocument();
    await part("Proyección");
    expect(screen.getByText(/Con 10 facturas podrás mover/)).toBeInTheDocument();
  });

  it("can be tried again when it could not be read", async () => {
    mocks.problem = { message: "Failed to fetch" };
    await open();
    mocks.problem = null;
    await press("Reintentar");
    expect(screen.getByRole("heading", { level: 2, name: /El negocio crece/ })).toBeInTheDocument();
  });
});

it("the lines say their numbers with the keyboard", () => {
  render(<LineChart label="Ventas" labels={["Enero", "Febrero"]} ticks={[{ at: 0, label: "Ene" }]} format={(value) => `${value} pesos`} series={[{ name: "Ahora", tone: "blue", values: [5, null] }, { name: "Antes", tone: "grey", values: [3, 4] }]} />);
  const chart = screen.getByRole("img", { name: "Ventas" });
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(screen.getByRole("status")).toHaveTextContent("EneroAhora 5 pesosAntes 3 pesos");
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(screen.getByRole("status")).toHaveTextContent("FebreroAntes 4 pesos");
  fireEvent.blur(chart);
  expect(screen.queryByRole("status")).toBeNull();
});
