import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssignModal } from "../components/ui/AssignModal";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("../../supabaseClient", () => ({
  supabase: { from },
}));

const makeQuery = (result) => {
  const promise = Promise.resolve(result);
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    then: (resolve, reject) => promise.then(resolve, reject),
  };
  return query;
};

const setup = (props) => {
  const spies = { onClose: vi.fn(), onConfirm: vi.fn() };
  render(<AssignModal open order={{ id: "12345678-order", client_name: "Cliente" }} loading={false} role="quote" {...spies} {...props} />);
  return spies;
};

describe("AssignModal", () => {
  beforeEach(() => {
    from.mockReset();
  });

  it("shows the candidate-loading error instead of an empty-state message, and tries again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    from.mockReturnValueOnce(makeQuery({ data: null, error: { code: "42501", message: "permission denied for table profiles" } }))
      .mockReturnValueOnce(makeQuery({ data: [{ id: "cashier-1", name: "Caja Uno", role: "quote" }], error: null }));
    setup();

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar la lista de personas.");
    expect(screen.queryByText(/No hay nadie activo en Caja/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar a Caja" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("button", { name: "Caja Uno" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["designer", "Enviar a Diseño"],
    ["quote", "Enviar a Caja"],
    ["delivery", "Enviar a Entrega"],
  ])("names the window of %s and its button alike, and shows which order it is", async (role, action) => {
    from.mockReturnValue(makeQuery({ data: [{ id: "person-1", name: "Ana Ruiz", role }], error: null }));
    const { onConfirm, onClose } = setup({ role });

    expect(screen.getByRole("dialog", { name: action })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("Orden #12345678")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Ana Ruiz" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: action }));
    expect(onConfirm).toHaveBeenCalledWith("person-1");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("stays open and locked while it saves", async () => {
    from.mockReturnValue(makeQuery({ data: [{ id: "cashier-1", name: "Caja Uno", role: "quote" }], error: null }));
    const { onClose } = setup({ loading: true });
    expect(await screen.findByRole("button", { name: "Caja Uno" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
