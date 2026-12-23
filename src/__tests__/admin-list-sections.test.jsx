import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminCreditsModule from "../components/admin-credits/AdminCreditsModule";
import AdminMaterialsModule from "../components/admin-materials/AdminMaterialsModule";
import AdminTeamModule from "../components/employees/AdminTeamModule";

const tab = (name) => screen.getByRole("button", { name });
const names = () => screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[0].textContent);

describe("admin credits list", () => {
  const group = (index, pendingCount) => ({
    client: { id: `c${index}`, name: `Cliente ${index}`, phone: "809" },
    invoices: [{ invoiceNumber: `F-${index}`, order_id: `o${index}` }],
    pendingCount,
  });
  const groups = [...Array.from({ length: 12 }, (_, index) => group(index + 1, 1)), group(13, 0)];
  const props = { groups, formatCreditDate: () => "—", onOpenClient: vi.fn(), onRetry: vi.fn() };

  it("starts on the pending clients, with the real count of each tab, and pages them", () => {
    render(<AdminCreditsModule {...props} />);
    expect(tab(/Pendientes\s*12/)).toHaveAttribute("aria-pressed", "true");
    expect(tab(/Al día\s*1/)).toBeInTheDocument();
    expect(names()).toHaveLength(10);
    fireEvent.click(tab(/Al día/));
    expect(screen.getByRole("row", { name: "Ver créditos de Cliente 13" })).toBeInTheDocument();
  });

  it("finds a client by invoice, opens it, and keeps the search on the way back", () => {
    const { rerender } = render(<AdminCreditsModule {...props} />);
    fireEvent.change(screen.getByLabelText("Buscar créditos"), { target: { value: "f-12" } });
    fireEvent.keyDown(screen.getByRole("row", { name: "Ver créditos de Cliente 12" }), { key: "Enter" });
    expect(props.onOpenClient).toHaveBeenCalledWith("c12");

    rerender(<AdminCreditsModule {...props} detail={<p>Detalle</p>} />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    rerender(<AdminCreditsModule {...props} />);
    expect(screen.getByLabelText("Buscar créditos")).toHaveValue("f-12");
  });

  it("offers a retry instead of an empty list when the load fails", () => {
    render(<AdminCreditsModule {...props} groups={[]} error="No se pudieron cargar los créditos." />);
    expect(screen.queryByText(/No hay créditos/)).not.toBeInTheDocument();
    fireEvent.click(tab("Reintentar"));
    expect(props.onRetry).toHaveBeenCalled();
  });
});

describe("admin materials list", () => {
  const handlers = () => ({ onAdd: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onActivity: vi.fn() });
  const actions = { materials: handlers(), terminations: handlers() };
  const material = { id: "m1", name: "Vinil", production_area_code: "ploteo" };
  const termination = { id: "t1", name: "Ojales", production_area_code: "digital" };

  it("filters by area and sends each action to its own catalogue", () => {
    render(
      <AdminMaterialsModule
        materials={[material, { id: "m2", name: "Tela", production_area_code: null }]} terminations={[termination]}
        areas={[{ code: "ploteo", label: "Ploteo" }, { code: "digital", label: "Impresión" }]} actions={actions}
      />,
    );
    fireEvent.click(tab("Área de producción: Todas"));
    fireEvent.click(tab("Ploteo"));
    expect(names()).toEqual(["Vinil"]);
    fireEvent.click(tab("Ver actividad de Vinil"));
    expect(actions.materials.onActivity).toHaveBeenCalledWith(material, tab("Ver actividad de Vinil"));

    fireEvent.click(tab("Limpiar filtros"));
    fireEvent.click(tab(/Terminaciones/));
    fireEvent.click(tab("Registrar terminación"));
    fireEvent.click(tab("Eliminar Ojales"));
    expect(actions.terminations.onAdd).toHaveBeenCalled();
    expect(actions.terminations.onDelete).toHaveBeenCalledWith(termination);
    expect(actions.materials.onDelete).not.toHaveBeenCalled();
  });
});

describe("admin team list", () => {
  const profiles = [
    { id: "me", name: "Admin", role: "admin", active: true },
    { id: "s1", name: "Vendedor 1", role: "seller", active: true },
    { id: "s2", name: "Vendedor 2", role: "seller", active: false },
  ];
  const props = {
    profiles, currentUserId: "me", getUserName: (profile) => profile.name, isActive: (profile) => profile.active,
    onOpen: vi.fn(), onEdit: vi.fn(), onToggleActive: vi.fn(),
  };
  beforeEach(() => vi.clearAllMocks());

  it("never offers to deactivate oneself, and a row action does not open the employee", () => {
    render(<AdminTeamModule {...props} />);
    expect(screen.queryByRole("button", { name: "Desactivar Admin" })).not.toBeInTheDocument();
    fireEvent.click(tab("Desactivar Vendedor 1"));
    expect(props.onToggleActive).toHaveBeenCalledWith(profiles[1]);
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it("combines the tab with the role", () => {
    render(<AdminTeamModule {...props} />);
    fireEvent.click(tab("Rol en el sistema: Todos"));
    fireEvent.click(tab("Vendedor"));
    expect(tab(/Activos\s*1/)).toBeInTheDocument();
    fireEvent.click(tab(/Desactivados\s*1/));
    expect(tab("Activar Vendedor 2")).toBeInTheDocument();
  });
});
