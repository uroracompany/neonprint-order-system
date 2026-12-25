import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ReminderWindow from "../components/credits/ReminderWindow";

const NOW = Date.parse("2026-12-24T15:00:00.000Z");
const client = { name: "Hotel Marea", phone: "8095550199" };
const options = [
  { value: "admin", label: "Solo Administrador", description: "Caja no lo ve." },
  { value: "shared", label: "Administrador y Caja", description: "Lo ven los dos." },
];
const open = (props) => {
  const onSave = vi.fn();
  render(<ReminderWindow client={client} now={NOW} onClose={vi.fn()} onSave={onSave} {...props} />);
  return onSave;
};
const save = () => screen.getByRole("button", { name: "Guardar recordatorio" });

describe("window of a credit reminder, the same for Caja and Administración", () => {
  it("lets Administración choose who sees it", () => {
    const onSave = open({ visibilityOptions: options });
    expect(screen.getByText("Caja no lo ve.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/¿Quién lo ve\?/), { target: { value: "shared" } });
    expect(screen.getByText("Lo ven los dos.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("¿Para qué?"), { target: { value: " Llamar " } });
    fireEvent.click(screen.getByRole("button", { name: "En 3 días" }));
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ remindAt: "2026-12-27T09:00", note: "Llamar", visibility: "shared" });
  });

  it("does not ask Caja who sees it", () => {
    open();
    expect(screen.queryByText("¿Quién lo ve?")).not.toBeInTheDocument();
  });

  it("cannot be saved without a reason or a date, nor twice", () => {
    const onSave = open({ reminder: { remind_at: "2026-12-28T13:00:00.000Z", note: "Llamar" } });
    expect(screen.getByLabelText("¿Cuándo hay que llamarlo?")).toHaveValue("2026-12-28T09:00");
    fireEvent.change(screen.getByLabelText("¿Cuándo hay que llamarlo?"), { target: { value: "" } });
    expect(save()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Mañana" }));
    fireEvent.change(screen.getByLabelText("¿Para qué?"), { target: { value: "  " } });
    expect(save()).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("says that it is being saved and why it failed", () => {
    open({ saving: true, problem: "Sin conexión." });
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(screen.getByText("Sin conexión.")).toBeInTheDocument();
  });
});
