import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const business = vi.hoisted(() => Object.fromEntries(["listClientAccounts", "readTeamProductivity", "listOpenCredits", "listDebtors"].map((name) => [name, vi.fn()])));
const people = vi.hoisted(() => Object.fromEntries([
  "listEmployees", "saveEmployee", "setEmployeeActive", "restoreEmployee", "retireEmployee", "retireClient", "restoreClient", "updateClient", "listClientOrders", "listClientPurchases",
].map((name) => [name, vi.fn()])));
const invoices = vi.hoisted(() => ({ list: {} }));
vi.mock("../../supabaseClient", () => ({ supabase: {} }));
vi.mock("../services/adminBusinessService", () => business);
vi.mock("../services/adminPeopleService", () => people);
vi.mock("../hooks/useOrdersRealtimeSync", () => ({ default: vi.fn() }));
vi.mock("../hooks/useInvoiceList", () => ({ useInvoiceList: () => invoices.list }));

import AdminClients from "../components/admin/AdminClients";
import AdminDebtors from "../components/admin/AdminDebtors";
import AdminTeam from "../components/admin/AdminTeam";
import { TEAM } from "../test-utils/team-productivity";
import { getNow } from "../utils/serverTime";

const answer = (data) => ({ data, error: null });
const daysAgo = (days) => new Date(getNow().getTime() - days * 86_400_000).toISOString();
const onMessage = vi.fn();
const onTab = vi.fn();
const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const write = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const dialog = (name) => within(screen.getByRole("dialog", name && { name }));
const open = (part) => act(async () => { render(part); });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("Clientes", () => {
  const account = (extra) => ({ id: "c1", name: "Café Aurora", phone: "8095550112", email: null, notes: null, bought: 12000, owed: 4500, credits: 0, orders: 5, last_order_at: daysAgo(2), deleted_at: null, ...extra });
  const openClients = (filter = "all") => open(<AdminClients userId="yo" filter={filter} onFilterChange={onMessage} onMessage={onMessage} onCreateOrder={vi.fn()} onOpenOrder={onMessage} />);
  beforeEach(() => {
    business.listClientAccounts.mockResolvedValue(answer([account(), account({ id: "c2", name: "Clínica Sol", owed: 0, last_order_at: daysAgo(74) })]));
    people.listClientOrders.mockResolvedValue(answer([{ id: "9f3a21b0-1111-4111-8111-111111111111", status: "in_Design", description: "Letrero" }]));
    people.listClientPurchases.mockResolvedValue(answer([]));
  });

  it("shows only the ones of the filter, and whoever is searched for", async () => {
    await openClients("gone");
    expect(screen.getByText("Clínica Sol")).toBeInTheDocument();
    expect(screen.queryByText("Café Aurora")).not.toBeInTheDocument();
    await act(async () => write("Buscar un cliente", "aurora"));
    expect(screen.getByText("Café Aurora")).toBeInTheDocument();
  });

  it("opens a client with their orders, and asks before it retires them", async () => {
    people.retireClient.mockResolvedValue(answer({}));
    await openClients("owes");
    await press("Ver");
    expect(dialog().getByText("Se está diseñando.")).toBeInTheDocument();
    await press(/^Abrir la orden/);
    expect(onMessage).toHaveBeenLastCalledWith("9f3a21b0-1111-4111-8111-111111111111");
    await press("Dar de baja");
    expect(people.retireClient).not.toHaveBeenCalled();
    await press("Dar de baja", dialog("¿Dar de baja a Café Aurora?"));
    expect(people.retireClient).toHaveBeenCalledWith("c1");
    expect(onMessage).toHaveBeenLastCalledWith("Café Aurora quedó de baja");
  });
});

describe("Quién debe", () => {
  it("puts the oldest debt first and opens its invoice or its order", async () => {
    const onOpenInvoice = vi.fn();
    const onOpenOrder = vi.fn();
    invoices.list = { loaded: true, failed: false, refresh: vi.fn(), all: [{ id: "f1", code: "F-1", billing_code: "B-10", client_id: "c1", client_name: "Café Aurora", client_phone: "8095550112", status: "partial", balance: 2000, sent_at: daysAgo(10), order_id: "o1" }] };
    business.listOpenCredits.mockResolvedValue(answer([{ id: "r1", order_id: "o2", client_id: "c2", invoice_number: "B-2", issued_at: daysAgo(90), client: { name: "Colegio Sur", phone: null } }]));
    business.listDebtors.mockResolvedValue(answer([{ id: "f1", client: { id: "c1", name: "Café Aurora", phone: "8095550199" } }]));
    await open(<AdminDebtors userId="yo" onOpenInvoice={onOpenInvoice} onOpenOrder={onOpenOrder} />);
    expect(screen.getByText("Te deben RD$ 2,000 en total")).toBeInTheDocument();
    const [oldest, newest] = screen.getAllByRole("button", { name: "Ver" });
    await act(async () => { fireEvent.click(oldest); });
    expect(dialog().getByText("Crédito sin monto")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument();
    await press("Ver B-2");
    expect(onOpenOrder).toHaveBeenCalledWith("o2");
    if (screen.queryByRole("dialog")) await press("Cerrar", dialog());
    await act(async () => { fireEvent.click(newest); });
    expect(screen.getByRole("link", { name: "Recordarle por WhatsApp" }).href).toContain("8095550199");
    await press("Ver B-10");
    expect(onOpenInvoice).toHaveBeenCalledWith("f1");
  });
});

describe("Equipo", () => {
  const person = (extra) => ({ id: "carla", name: "Carla Ruiz", email: "carla@food.test", role: "designer", employment_status: true, deleted_at: null, ...extra });
  const openTeam = () => open(<AdminTeam userId="yo" tab="users" onTab={onTab} onMessage={onMessage} />);
  beforeEach(() => {
    people.listEmployees.mockResolvedValue(answer([person(), person({ id: "yo", name: "Rosa Gil", email: "rosa@food.test", role: "admin" }), person({ id: "ana", name: "Ana Paz", deleted_at: daysAgo(30) })]));
    business.readTeamProductivity.mockResolvedValue(answer(TEAM));
  });

  it("adds an employee only with a password that is long enough", async () => {
    people.saveEmployee.mockResolvedValue(answer({}));
    await openTeam();
    await press("Agregar empleado");
    write("Nombre", "Luis Mota");
    write("Correo", "luis@food.test");
    write("Contraseña", "corta");
    await press("Diseño", dialog());
    await press("Agregar empleado", dialog());
    expect(people.saveEmployee).not.toHaveBeenCalled();
    expect(dialog().getByText("La contraseña debe tener más de 12 caracteres.")).toBeInTheDocument();
    write("Contraseña", "una-frase-larga-7");
    await press("Agregar empleado", dialog());
    expect(people.saveEmployee).toHaveBeenCalledWith(null, { name: "Luis Mota", email: "luis@food.test", role: "designer", password: "una-frase-larga-7" });
    expect(onMessage).toHaveBeenCalledWith("Luis Mota ya puede entrar");
  });

  it("does not let who has work leave, and says why", async () => {
    people.retireEmployee.mockResolvedValue({ data: null, error: new Error("Todavía tiene 2 trabajos a su nombre. Pásaselos a otra persona primero.") });
    await openTeam();
    await press("Editar a Carla Ruiz");
    await press("Dar de baja", dialog());
    await press("Dar de baja", dialog("¿Dar de baja a Carla Ruiz?"));
    expect(screen.getByText(/Todavía tiene 2 trabajos/)).toBeInTheDocument();
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("does not let the person who looks leave themselves out", async () => {
    await openTeam();
    await press("Editar a Rosa Gil");
    expect(screen.queryByRole("button", { name: "Desactivar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dar de baja" })).not.toBeInTheDocument();
    expect(screen.queryByText("¿Dónde trabaja?")).not.toBeInTheDocument();
  });

  it("finds somebody and changes their data at once", async () => {
    people.saveEmployee.mockResolvedValue(answer({}));
    await openTeam();
    await act(async () => write("Buscar a un empleado", "carla@"));
    expect(screen.queryByText("Rosa Gil")).not.toBeInTheDocument();
    await press("Editar a Carla Ruiz");
    expect(button("Guardar cambios")).toBeDisabled();
    write("Nombre", "Carla Ruiz Mota");
    await press("Guardar cambios");
    expect(people.saveEmployee).toHaveBeenCalledWith("carla", { name: "Carla Ruiz Mota", email: "carla@food.test", role: "designer", password: "" });
    expect(onMessage).toHaveBeenCalledWith("Cambios guardados");
  });

  it("stops somebody after asking, and lets them enter again without it", async () => {
    people.setEmployeeActive.mockResolvedValue(answer({}));
    people.listEmployees.mockResolvedValue(answer([person(), person({ id: "beto", name: "Beto", employment_status: false })]));
    await openTeam();
    await press("Editar a Carla Ruiz");
    await press("Desactivar");
    expect(people.setEmployeeActive).not.toHaveBeenCalled();
    await press("Desactivar", dialog("¿Desactivar a Carla Ruiz?"));
    expect(people.setEmployeeActive).toHaveBeenCalledWith("carla", false);
    await press("Editar a Beto");
    await press("Activar");
    expect(people.setEmployeeActive).toHaveBeenLastCalledWith("beto", true);
  });

  it("brings back somebody who left, whose data is not a form", async () => {
    people.restoreEmployee.mockResolvedValue(answer({}));
    await openTeam();
    await press("Ver las de baja (1)");
    await press("Editar a Ana Paz");
    expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
    await press("Volver al equipo");
    expect(people.restoreEmployee).toHaveBeenCalledWith("ana");
  });

  it("leads from a department to its productivity", async () => {
    await openTeam();
    await press("Ver la productividad de Diseño");
    expect(onTab).toHaveBeenCalledWith("productivity");
  });

  it("puts each person in the table with what they did this month", async () => {
    people.listEmployees.mockResolvedValue(answer([person({ id: "ivonne", name: "Ivonne Batista" })]));
    await openTeam();
    const design = within(screen.getByRole("rowgroup", { name: "Diseño" }));
    expect(design.getByRole("row", { name: /Ivonne Batista/ })).toHaveTextContent("50 órdenes");
    expect(screen.getByRole("columnheader", { name: "Contra el mes anterior" })).toBeInTheDocument();
  });

  it("shows only the department that is chosen, but searches in all of them", async () => {
    await openTeam();
    await press("Administración");
    expect(screen.queryByText("Carla Ruiz")).not.toBeInTheDocument();
    await act(async () => write("Buscar a un empleado", "carla"));
    expect(screen.getByText("Carla Ruiz")).toBeInTheDocument();
  });

  it("shows who left only when asked", async () => {
    await openTeam();
    expect(screen.queryByText("Ana Paz")).not.toBeInTheDocument();
    await press("Ver las de baja (1)");
    expect(screen.getByText("Ana Paz")).toBeInTheDocument();
  });

  it("still shows the team when what they did cannot be read", async () => {
    business.readTeamProductivity.mockResolvedValue({ data: null, error: { message: "sin red" } });
    await openTeam();
    expect(screen.getByText("Carla Ruiz")).toBeInTheDocument();
    expect(screen.getByText("No se pudo cargar lo que hizo cada uno.")).toBeInTheDocument();
  });
});
