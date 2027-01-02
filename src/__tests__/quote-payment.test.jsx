import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PaymentCard from "../components/quote/PaymentCard";
import { AUTHORIZED, makeQuoteOrder } from "../test-utils/quote-orders";

const onSave = vi.fn();
const onChooseClient = vi.fn();
const button = (name) => screen.getByRole("button", { name });
const PARTIAL = { payment_status: "parcial", invoice_number: "F-1048", status: "in_Completed", ...AUTHORIZED };
const show = (order, props) => render(<PaymentCard order={makeQuoteOrder(order)} onSave={onSave} onChooseClient={onChooseClient} {...props} />);

beforeEach(() => vi.resetAllMocks());

describe("payment of an order without an invoice", () => {
  it("settles the rest as paid or on credit", () => {
    show(PARTIAL);
    expect(screen.getByRole("region", { name: "Cobro" })).toHaveTextContent(/F-1048.*Parcial/);
    expect(button("Guardar pago")).toBeDisabled();
    fireEvent.click(button("Pagado"));
    fireEvent.click(button("Guardar pago"));
    expect(onSave).toHaveBeenCalledExactlyOnceWith("pagado");
  });

  it("asks for a registered client before the credit", () => {
    show({ ...PARTIAL, client_id: null });
    fireEvent.click(button("Crédito"));
    expect(button("Guardar pago")).toBeDisabled();
    fireEvent.click(button("Elegir cliente"));
    expect(onChooseClient).toHaveBeenCalledOnce();
  });

  it("does not send it twice while it saves", () => {
    const { rerender } = show(PARTIAL);
    fireEvent.click(button("Pagado"));
    rerender(<PaymentCard order={makeQuoteOrder(PARTIAL)} busy onSave={onSave} onChooseClient={onChooseClient} />);
    expect(button("Guardar pago")).toBeDisabled();
  });

  it("is only read when there is nothing to settle", () => {
    show({ invoice_number: "F-1048", payment_status: "credito" });
    expect(screen.getByRole("region", { name: "Cobro" })).toHaveTextContent(/F-1048.*Crédito/);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
