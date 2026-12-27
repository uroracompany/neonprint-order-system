import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PaymentCard from "../components/quote/PaymentCard";
import PaymentWindow from "../components/quote/PaymentWindow";
import { usePaymentForm } from "../hooks/usePaymentForm";
import { AUTHORIZED, makeQuoteOrder } from "../test-utils/quote-orders";

const onSave = vi.fn();
const onClose = vi.fn();
const onChooseClient = vi.fn();
const button = (name) => screen.getByRole("button", { name });
const states = () => within(screen.getByRole("group", { name: "Estado del pago" })).getAllByRole("button");
const write = (value) => fireEvent.change(screen.getByLabelText("Código de factura"), { target: { value } });
const save = (name = "Guardar pago") => act(async () => { fireEvent.click(button(name)); });

const show = (order) => <PaymentWindow order={makeQuoteOrder(order)} onSave={onSave} onClose={onClose} onChooseClient={onChooseClient} />;
const openWindow = (order) => render(show(order));

beforeEach(() => {
  vi.resetAllMocks();
  onSave.mockResolvedValue({ ok: true });
});

describe("window that collects an order", () => {
  it("asks for the invoice code and the state, and starts in the code", async () => {
    openWindow();
    expect(screen.getByRole("dialog", { name: "Registrar pago" })).toHaveTextContent("Café Aurora");
    expect(states().map((item) => item.textContent)).toEqual(["Parcial", "Crédito", "Pagado"]);
    expect(states().every((item) => item.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(button("Guardar pago")).toBeDisabled();
    expect(screen.queryByText(/comprobante/i)).not.toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByLabelText("Código de factura")).toHaveFocus());
  });

  it("saves the code and the state in one click", async () => {
    openWindow();
    fireEvent.click(button("Pagado"));
    expect(screen.getByRole("status")).toHaveTextContent("Escribe el código de factura");
    write("F-1048");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await save();
    expect(onSave).toHaveBeenCalledExactlyOnceWith(makeQuoteOrder(), expect.objectContaining({ status: "pagado", invoice: "F-1048" }));
  });

  it("saves the code alone, and says so in the button", async () => {
    openWindow();
    write("F-1048");
    await save("Guardar código");
    expect(onSave.mock.calls[0][1]).toMatchObject({ status: "", invoice: "F-1048" });
  });

  it("asks for a registered client before the credit, and lets Caja choose one", () => {
    openWindow({ client_id: null });
    write("F-1048");
    fireEvent.click(button("Crédito"));
    expect(button("Guardar pago")).toBeDisabled();
    fireEvent.click(button("Elegir cliente"));
    expect(onChooseClient).toHaveBeenCalledOnce();
  });

  it("does not show as a field the code that Ventas writes", () => {
    openWindow({ invoice_assignment_mode: "seller", invoice_number: "F-9" });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("F-9")).toBeInTheDocument();
  });

  it("keeps what the payment has and offers only what is left", () => {
    openWindow({ payment_status: "parcial", invoice_number: "F-9" });
    expect(screen.getByRole("dialog", { name: "Completar pago" })).toBeInTheDocument();
    expect(states().map((item) => [item.textContent, item.getAttribute("aria-pressed")])).toEqual([["Parcial", "true"], ["Pagado", "false"]]);
  });

  it("corrects a payment only to pending or partial", () => {
    openWindow({ payment_status: "pagado", invoice_number: "F-9" });
    expect(screen.getByRole("dialog", { name: "Corregir pago" })).toBeInTheDocument();
    expect(states().map((item) => item.textContent)).toEqual(["Pendiente", "Parcial", "Pagado"]);
    expect(button("Guardar pago")).toBeDisabled();
  });

  it("collects the rest of what is already in Producción", () => {
    openWindow({ payment_status: "parcial", invoice_number: "F-9", status: "in_Completed", ...AUTHORIZED });
    expect(states().map((item) => item.textContent)).toEqual(["Parcial", "Crédito", "Pagado"]);
  });

  it("does not send it twice, and cannot be closed while it saves", async () => {
    let finish;
    onSave.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    openWindow({ invoice_number: "F-1048" });
    fireEvent.click(button("Pagado"));
    await save();
    expect(button("Guardando…")).toBeDisabled();
    expect(button("Volver")).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { finish({ ok: true }); });
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("keeps what was written when it could not be saved", async () => {
    onSave.mockResolvedValue({ ok: false, problem: "No se pudo guardar el pago." });
    openWindow();
    write("F-1048");
    fireEvent.click(button("Parcial"));
    await save();
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo guardar el pago.");
    expect(screen.getByLabelText("Código de factura")).toHaveValue("F-1048");
    expect(button("Parcial")).toHaveAttribute("aria-pressed", "true");
    expect(button("Guardar pago")).toBeEnabled();
  });

  it("keeps what was written when only the code was saved", async () => {
    const left = makeQuoteOrder({ invoice_number: "F-1048", updated_at: "v2" });
    const { rerender } = openWindow();
    // The page reads the order again before it answers.
    onSave.mockImplementation(async () => {
      rerender(show(left));
      return { ok: false, problem: "Sin conexión.", order: left };
    });
    write("F-1048");
    fireEvent.click(button("Crédito"));
    await save();
    expect(button("Crédito")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Sin conexión.");
  });

  it("drops what was written when somebody else changed the payment, and says it", () => {
    const { rerender } = openWindow({ invoice_number: "F-1048" });
    fireEvent.click(button("Crédito"));
    rerender(show({ invoice_number: "F-1048", payment_status: "parcial", updated_at: "v2" }));
    expect(screen.getByRole("alert")).toHaveTextContent("cambió en otro lugar");
    expect(button("Guardar pago")).toBeDisabled();
  });

  it("keeps what was written when the change is about something else", () => {
    const { rerender } = openWindow();
    write("F-1048");
    rerender(show({ delivery_date: "2026-12-31", updated_at: "v2" }));
    expect(screen.getByLabelText("Código de factura")).toHaveValue("F-1048");
  });

  it("is not lost with a click outside once something was written", () => {
    openWindow();
    const outside = screen.getByRole("dialog").parentElement;
    write("F-1048");
    fireEvent.mouseDown(outside);
    fireEvent.click(outside);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(button("Volver"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("payment in the page of an order", () => {
  const Card = ({ order }) => {
    const form = usePaymentForm({ order, onSave });
    return <PaymentCard order={order} form={form} onChooseClient={onChooseClient} />;
  };

  it("is the same form, and says when it was saved", async () => {
    render(<Card order={makeQuoteOrder({ invoice_number: "F-1048" })} />);
    fireEvent.click(button("Pagado"));
    await save();
    expect(screen.getByRole("status")).toHaveTextContent(/^Guardado /);
  });

  it("is only read when there is nothing to change", () => {
    render(<Card order={makeQuoteOrder({ invoice_number: "F-1048", payment_status: "credito" })} />);
    expect(screen.getByRole("region", { name: "Cobro" })).toHaveTextContent(/F-1048.*Crédito/);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
