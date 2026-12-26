import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ReasonWindow from "../components/workbench/orderforms/ReasonWindow";
import { getBoardMessage } from "../components/workbench/orderboard/boardMessages";

const actions = { onRetry: vi.fn(), onCreate: vi.fn(), onClear: vi.fn(), onClearSearch: vi.fn() };
const empty = { title: "Aquí verás tus órdenes", text: "Todavía no hay ninguna." };
const labels = (message) => message.actions.map((action) => action.label);

describe("list messages shared by every section", () => {
  it("puts the connection error first and offers to try again", () => {
    const message = getBoardMessage({ ...actions, empty, error: true, search: "aurora", filtered: true });
    expect(message.icon).toBe("offline");
    expect(labels(message)).toEqual(["Reintentar"]);
  });

  it("tells apart a search with and without filters", () => {
    expect(labels(getBoardMessage({ ...actions, empty, search: "aurora" }))).toEqual(["Borrar búsqueda", "Crear orden"]);
    const filtered = getBoardMessage({ ...actions, empty, search: "aurora", filtered: true });
    expect(filtered.title).toBe("No encontramos «aurora»");
    expect(labels(filtered)).toEqual(["Quitar filtros", "Crear orden"]);
  });

  it("does not offer to create an order where the section cannot", () => {
    expect(labels(getBoardMessage({ ...actions, onCreate: undefined, empty, search: "aurora" }))).toEqual(["Borrar búsqueda"]);
    expect(labels(getBoardMessage({ ...actions, onCreate: undefined, empty }))).toEqual([]);
  });

  it("takes the words of the section when there is nothing to show", () => {
    expect(getBoardMessage({ ...actions, empty }).title).toBe(empty.title);
    expect(getBoardMessage({ ...actions, empty, filtered: true, settled: { title: "Todo al día" } })).toMatchObject({ icon: "check", title: "Todo al día" });
    expect(labels(getBoardMessage({ ...actions, empty, filtered: true }))).toEqual(["Quitar filtros"]);
  });
});

describe("ReasonWindow", () => {
  const setup = (props) => render(
    <ReasonWindow
      order={{ id: "9f3a7e7d-0000", client_name: "Café Aurora" }}
      title="Devolver a Ventas"
      question="¿Qué hace falta?"
      reasons={["Falta la medida"]}
      confirmLabel="Devolver a Ventas"
      busyLabel="Devolviendo..."
      onClose={vi.fn()}
      onConfirm={vi.fn()}
      {...props}
    />
  );
  const confirm = () => screen.getByRole("button", { name: "Devolver a Ventas" });

  it("needs a reason, and a common one fills the text", () => {
    const onConfirm = vi.fn();
    setup({ onConfirm });
    expect(confirm()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Falta la medida" }));
    expect(screen.getByRole("textbox")).toHaveValue("Falta la medida");
    fireEvent.click(confirm());
    expect(onConfirm).toHaveBeenCalledWith("Falta la medida");
  });

  it("says how much is missing when the reason is too short", () => {
    setup({ minLength: 10 });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  medida " } });
    expect(screen.getByText("Escribe al menos 10 caracteres.")).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
  });

  it("cannot be sent twice while it is being saved", () => {
    setup({ busy: true });
    expect(screen.getByRole("button", { name: "Devolviendo..." })).toBeDisabled();
  });
});
