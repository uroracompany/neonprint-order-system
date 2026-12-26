import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoardHeader from "../components/workbench/orderboard/BoardHeader";

afterEach(cleanup);

describe("BoardHeader", () => {
  it("shows who works in the section and runs each button", () => {
    const run = { create: vi.fn(), client: vi.fn(), refresh: vi.fn(), logout: vi.fn() };
    render(
      <BoardHeader
        title="Ventas"
        person="Ana"
        dateLabel="jueves, 24 de diciembre"
        actions={[
          { label: "Nueva orden", icon: "plus", primary: true, onClick: run.create },
          { label: "Agregar cliente", icon: "user", onClick: run.client },
        ]}
        onRefresh={run.refresh}
        onLogout={run.logout}
        notifications={<button type="button">Campana</button>}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Ventas" })).toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent("Ana · jueves, 24 de diciembre");
    for (const name of ["Nueva orden", "Agregar cliente", "Recargar", "Cerrar sesión"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(Object.values(run).every((fn) => fn.mock.calls.length === 1)).toBe(true);
    expect(screen.getByRole("button", { name: "Campana" })).toBeInTheDocument();
  });

  it("leaves out the tools a section does not have", () => {
    render(<BoardHeader title="Solo lectura" person="Ana" dateLabel="hoy" />);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});

