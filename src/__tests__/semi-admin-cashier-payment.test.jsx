import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SemiAdminCashierPayment, { SemiAdminCompletePayment } from "../components/orders/SemiAdminCashierPayment";
import SemiAdminOperationalPanel from "../components/orders/SemiAdminOperationalPanel";

const order = {
  id: "order-1",
  status: "in_Quote",
  payment_status: "Pending_Payment",
  invoice_assignment_mode: "cashier",
  invoice_number: "",
  quote_id: "semi-1",
  updated_at: "2026-12-17T10:00:00.000Z",
};

describe("semi_admin Caja payment (owner decision D1)", () => {
  it("muestra el responsable y evita indicar un cobro a quien solo consulta", async () => {
    render(<SemiAdminOperationalPanel order={order} currentUserId="otro"
      onLoadCatalog={vi.fn().mockResolvedValue({ actions: [], candidates: { quote: [{ id: "semi-1", name: "Caja Uno" }] } })} />);
    expect(await screen.findByText("Caja Uno")).toBeVisible();
    expect(screen.getByText(/Lo registra el responsable/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Guardar pago" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cambiar responsable" })).toBeNull();
  });

  it("retira el cobro obsoleto cuando falla el catálogo y permite reintentar", async () => {
    const user = userEvent.setup();
    const onLoadCatalog = vi.fn()
      .mockResolvedValueOnce({ actions: [{ key: "cashier_payment" }] })
      .mockRejectedValueOnce(new Error("No se pudo consultar el catálogo."))
      .mockResolvedValueOnce({ actions: [] });
    const props = { currentUserId: "semi-1", onLoadCatalog };
    const { rerender } = render(<SemiAdminOperationalPanel order={order} {...props} />);
    expect(await screen.findByRole("button", { name: "Guardar pago" })).toBeDisabled();
    rerender(<SemiAdminOperationalPanel order={{ ...order, updated_at: "2026-12-17T11:00:00Z" }} {...props} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("catálogo");
    expect(screen.queryByRole("button", { name: "Guardar pago" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Yo")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Guardar pago" })).toBeNull();
  });

  it("offers Pagado and Parcial only, never credit, and needs the Caja code", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<SemiAdminCashierPayment order={order} onSubmit={onSubmit} />);

    const status = screen.getByLabelText("Estado del pago");
    expect([...status.options].map((option) => option.value)).toEqual(["", "pagado", "parcial"]);
    const button = screen.getByRole("button", { name: "Guardar pago" });
    await user.selectOptions(status, "parcial");
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("Código de facturación"), " FAC-9 ");
    await user.click(button);
    expect(onSubmit).toHaveBeenCalledWith({ payment_status: "parcial", invoice_number: "FAC-9" });
  });

  it("keeps a seller-assigned code read-only and only completes a partial payment as Pagado", () => {
    render(<SemiAdminCashierPayment order={{ ...order, invoice_assignment_mode: "seller", invoice_number: "V-100", payment_status: "parcial" }} onSubmit={vi.fn()} />);

    const invoice = screen.getByLabelText("Código de facturación");
    expect(invoice).toHaveValue("V-100");
    expect(invoice).toHaveAttribute("readonly");
    expect([...screen.getByLabelText("Estado del pago").options].map((option) => option.value)).toEqual(["pagado"]);
    expect(screen.getByRole("button", { name: "Guardar pago" })).toBeEnabled();
  });

  it("asks to confirm before marking a partial payment in Production as paid", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<SemiAdminCompletePayment onSubmit={onSubmit} />);

    const button = screen.getByRole("button", { name: "Marcar como pagado" });
    expect(button).toBeDisabled();
    await user.click(screen.getByLabelText("Confirmo que el cliente completó el pago."));
    await user.click(button);
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("shows the Caja sections in the panel only when the catalog offers them", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <SemiAdminOperationalPanel
        order={{ ...order, payment_status: "parcial", invoice_number: "FAC-1" }}
        currentUserId="semi-1"
        onAction={onAction}
        onLoadCatalog={vi.fn().mockResolvedValue({ actions: [{ key: "authorize_production" }] })}
      />,
    );

    const authorize = await screen.findByRole("button", { name: "Autorizar Producción" });
    expect(screen.queryByRole("button", { name: "Guardar pago" })).not.toBeInTheDocument();
    await user.click(authorize);
    expect(onAction).toHaveBeenCalledWith("authorize_production", { order_id: "order-1" });
  });
});
