import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import OrderFormFields from "../components/orders/OrderFormFields";

describe("designer create order form presentation", () => {
  it("places the indefinite-date toggle in the delivery label row", () => {
    render(
      <OrderFormFields
        creationMode="designer"
        values={{ delivery_date: "", indefinido: false }}
        onChange={vi.fn()}
      />
    );

    const indefiniteLabel = screen.getByText("Por definir").closest("label");
    const dateInput = document.querySelector('input[type="date"]');

    expect(indefiniteLabel.parentElement).toHaveClass("ps-date-row");
    expect(indefiniteLabel.closest(".ps-field")).toBe(dateInput.closest(".ps-field"));
    expect(indefiniteLabel.parentElement).toContainElement(dateInput);
    expect(screen.getByText("Fecha de entrega").parentElement).not.toHaveTextContent("opcional");
  });

  it("shows compact order choices without the extra helper sentence", () => {
    const { rerender } = render(
      <OrderFormFields
        creationMode="designer"
        values={{ order_type: "orden normal" }}
        onChange={vi.fn()}
      />
    );

    expect(screen.getByLabelText("Normal")).toBeChecked();
    expect(screen.queryByText("Normal sigue el flujo estándar de producción.")).not.toBeInTheDocument();

    rerender(
      <OrderFormFields
        creationMode="designer"
        values={{ order_type: "orden 911" }}
        onChange={vi.fn()}
      />
    );

    expect(screen.getByLabelText("911—Urgente")).toBeChecked();
    expect(screen.queryByText("Urgente: prioridad máxima.")).not.toBeInTheDocument();
  });

  it("styles the selected Designer 911 option with a pink surface and pure black text", () => {
    const styles = readFileSync("src/css-components/designer-order-creation.css", "utf8");

    // The pink surface applies to the selected 911 option; unselected stays neutral.
    expect(styles).toMatch(/\.pd-order-create-fields \.pd-order-type-option\.urgent\.selected\s*\{[^}]*border-color:\s*#f43f5e;[^}]*background:\s*#fff1f2;/s);
    expect(styles).toMatch(/\.pd-order-create-fields \.pd-order-type-option\.urgent \.ps-order-type-label\s*\{[^}]*color:\s*#000000;/s);
  });

  it("associates Designer field errors with controls and renders each field error inline", () => {
    render(
      <OrderFormFields
        creationMode="designer"
        showClientDetails={false}
        showDesignType={false}
        showReferenceImages={false}
        values={{ order_type: "orden normal", delivery_date: "" }}
        fieldErrors={{
          client_id: "Selecciona un cliente registrado.",
          description: "La descripción del trabajo es requerida.",
          order_type: "Selecciona el tipo de orden.",
          delivery_date: "Selecciona una fecha o marca Por definir.",
        }}
      />
    );

    const clientInput = screen.getByRole("combobox", { name: "Cliente" });
    const description = screen.getByLabelText(/Descripción del trabajo/);
    const orderType = screen.getByRole("radiogroup", { name: "Tipo de orden" });
    const deliveryDate = screen.getByLabelText(/Fecha de entrega/);

    [clientInput, description, orderType, deliveryDate].forEach((control) => {
      expect(control).toHaveAttribute("aria-invalid", "true");
      expect(control.closest(".ps-field")).toHaveClass("ps-field-error");
      expect(control).toHaveAttribute("aria-describedby");
      expect(control.closest(".ps-field")).toHaveTextContent(/Selecciona|requerida/);
    });
  });

  it("stretches the voucher field wrapper to match the form column", () => {
    const styles = readFileSync(
      "src/css-components/designer-order-creation.css",
      "utf8"
    );

    expect(styles).toMatch(/\.pd-order-create-voucher\s+\.ps-field-input-wrapper\s*\{[^}]*display:\s*flex[^}]*flex:\s*1/s);
  });
});
