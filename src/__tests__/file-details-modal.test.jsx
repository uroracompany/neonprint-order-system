import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProductionFileDetailsModal } from "../components/orders/CreateOrderModal";

const catalog = {
  materials: { ploteo: ["Banner"], dtf: ["Film DTF"] },
  terminations: { ploteo: ["Ojales"], dtf: ["Corte"] },
};

describe("ProductionFileDetailsModal", () => {
  it("en modo Diseñador solo pide y guarda nombre de seguimiento y área", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <ProductionFileDetailsModal
        open
        designerMode
        fileName="banner.pdf"
        value={{ publicLabel: "Banner principal", areaCode: "ploteo" }}
        catalog={catalog}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    expect(screen.getByLabelText("Nombre visible en seguimiento")).toBeInTheDocument();
    expect(screen.getByLabelText("Área de producción")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Materiales" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Terminación" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Guardar Detalles" }));

    expect(onSave).toHaveBeenCalledWith({ publicLabel: "Banner principal", areaCode: "ploteo" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("en modo Diseñador sigue requiriendo un área de producción", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <ProductionFileDetailsModal
        open
        designerMode
        fileName="banner.pdf"
        value={{ publicLabel: "Banner principal", areaCode: "" }}
        catalog={catalog}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Guardar Detalles" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Selecciona el área de producción.")).toBeInTheDocument();
  });

  it("comparte la variante visual de formularios con Nueva orden", () => {
    render(<ProductionFileDetailsModal open fileName="banner.pdf" value={{}} catalog={catalog} onSave={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByRole("dialog")).toHaveClass("ps-file-details-modal", "ps-modal-form-visual");
  });

  it("restores and saves file identity and area without asking for unused specifications", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <ProductionFileDetailsModal
        open
        fileName="banner.pdf"
        value={{ publicLabel: "Banner principal", areaCode: "ploteo", materialNames: ["Banner"], terminationName: "Ojales" }}
        catalog={catalog}
        onSave={onSave}
        onClose={onClose}
      />
    );

    expect(screen.getByDisplayValue("Banner principal")).toBeInTheDocument();
    expect(screen.getByLabelText("Área de producción")).toHaveValue("ploteo");
    expect(screen.queryByRole("combobox", { name: "Materiales" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Terminación" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar Detalles" }));

    expect(onSave).toHaveBeenCalledWith({
      publicLabel: "Banner principal",
      areaCode: "ploteo",
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not close when required file details are missing", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<ProductionFileDetailsModal open fileName="sin-configurar.pdf" value={{}} catalog={catalog} onSave={onSave} onClose={onClose} />);

    await user.click(screen.getByRole("button", { name: "Guardar Detalles" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("Indica el nombre visible en seguimiento.")).toBeInTheDocument();
  });

  it("keeps the area required while unused file specifications stay absent", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <ProductionFileDetailsModal
        open
        fileName="sin-area.pdf"
        value={{ publicLabel: "Banner", areaCode: "" }}
        catalog={catalog}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole("combobox", { name: "Materiales" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Terminación" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar Detalles" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Selecciona el área de producción.")).toBeInTheDocument();
  });
});
