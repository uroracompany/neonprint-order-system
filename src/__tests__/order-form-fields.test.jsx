import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import OrderFormFields from "../components/orders/OrderFormFields";

const baseValues = {
  client_id: "client-1",
  client_name: "Cliente de prueba",
  client_phone: "8295550101",
  invoice_number: "FAC-100",
  invoice_assignment_mode: "seller",
  description: "Letrero luminoso",
  order_type: "orden normal",
  design_type: "INTERNAL_DESING",
  delivery_date: "",
  indefinido: true,
};

const renderFields = (overrides = {}) => {
  const props = {
    mode: "edit",
    creationMode: "designer",
    values: baseValues,
    onChange: vi.fn(),
    onSelectClient: vi.fn(),
    clients: [{ id: "client-1", name: "Cliente de prueba", phone: "8295550101" }],
    fieldErrors: {},
    showDesignFilesPreview: false,
    showReferenceImages: false,
    ...overrides,
  };
  return { ...render(<OrderFormFields {...props} />), props };
};

describe("OrderFormFields compartido", () => {
  it("precarga cliente, snapshot y factura de solo lectura junto con la descripción", () => {
    renderFields();

    expect(screen.getByRole("button", { name: "Cliente registrado" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre del cliente/)).toHaveValue("Cliente de prueba");
    expect(screen.getByLabelText(/Nombre del cliente/)).toBeDisabled();
    expect(screen.getByLabelText(/Telefono \/ Contacto/)).toHaveValue("8295550101");
    expect(screen.getByLabelText(/Telefono \/ Contacto/)).toBeDisabled();
    expect(screen.getByLabelText(/Número de Facturación/)).toHaveValue("FAC-100");
    expect(screen.getByLabelText(/Número de Facturación/)).toBeDisabled();
    expect(screen.getByLabelText(/Descripcion del trabajo/)).toHaveValue("Letrero luminoso");
  });

  it("usa las mismas tarjetas Normal/911 y de modalidad con selección controlada", () => {
    const { props } = renderFields();

    const normal = screen.getByLabelText(/Orden Normal/);
    const urgent = screen.getByLabelText(/Orden 911/);
    const internal = screen.getByLabelText(/Diseño Interno/);
    const external = screen.getByLabelText(/Diseño Externo/);
    expect(normal).toBeChecked();
    expect(urgent).not.toBeChecked();
    expect(internal).toBeChecked();
    expect(external).not.toBeChecked();
    expect(normal.closest(".ps-order-type-card")).toHaveClass("selected");
    expect(document.querySelectorAll(".ps-order-type-group input[type=radio]")).toHaveLength(4);

    fireEvent.click(urgent);
    expect(props.onChange).toHaveBeenCalledWith("order_type", "orden 911");
    fireEvent.click(external);
    expect(props.onChange).toHaveBeenCalledWith("design_type", "EXTERNAL_DESING");
  });

  it("representa la fecha nula con Por definir y conserva el checkbox controlado", () => {
    const { props } = renderFields();

    expect(screen.getByLabelText(/Fecha de entrega/)).toBeDisabled();
    const undefinedDate = screen.getByRole("checkbox", { name: "Por definir" });
    expect(undefinedDate).toBeChecked();
    fireEvent.click(undefinedDate);
    expect(props.onChange).toHaveBeenCalledWith("indefinido", false);
  });

  it("mantiene independientes los bloques de fuentes/preview y de referencias", () => {
    const { rerender } = renderFields({
      mode: "create",
      creationMode: "designer",
      values: { ...baseValues, invoice_number: "", design_type: "INTERNAL_DESING" },
      showDesignFilesPreview: false,
      showReferenceImages: true,
      referenceImages: <div data-testid="reference-block">Referencias</div>,
    });
    expect(screen.queryByTestId("design-block")).not.toBeInTheDocument();
    expect(screen.getByTestId("reference-block")).toBeInTheDocument();

    rerender(
      <OrderFormFields
        mode="edit"
        creationMode="designer"
        values={baseValues}
        onChange={vi.fn()}
        onSelectClient={vi.fn()}
        clients={[]}
        fieldErrors={{}}
        showDesignFilesPreview={false}
        showReferenceImages={false}
        designFilesPreview={<div data-testid="design-block">Archivos</div>}
        referenceImages={<div data-testid="reference-block">Referencias</div>}
      />,
    );
    expect(screen.queryByTestId("design-block")).not.toBeInTheDocument();
    expect(screen.queryByTestId("reference-block")).not.toBeInTheDocument();
  });

  it("conserva el bloque de recursos controlado cuando ambos flags están activos", () => {
    renderFields({
      values: { ...baseValues, design_type: "EXTERNAL_DESING" },
      showDesignFilesPreview: true,
      showReferenceImages: true,
      designFilesPreview: <div data-testid="design-block">Fuentes y preview</div>,
      referenceImages: <div data-testid="reference-block">Referencias</div>,
    });

    expect(screen.getByTestId("design-block")).toBeInTheDocument();
    expect(screen.getByTestId("reference-block")).toBeInTheDocument();
  });
});
