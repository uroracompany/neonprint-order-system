import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SemiAdminOperationalPanel from "../components/orders/SemiAdminOperationalPanel";
import { StatusBadge } from "../components/ui/Badge";
import { ORDER_STATUS } from "../utils/constants";

describe("etiquetas de estado de Semi-Admin", () => {
  it("muestra la etiqueta solicitada sin alterar la etiqueta global por defecto", () => {
    const { rerender } = render(<StatusBadge status={ORDER_STATUS.IN_COMPLETED} />);
    expect(screen.getByText("Completada")).toBeInTheDocument();

    rerender(<StatusBadge status={ORDER_STATUS.IN_COMPLETED} labelOverride="Lista para entregar" />);
    expect(screen.getByText("Lista para entregar")).toBeInTheDocument();
    expect(screen.queryByText("Completada")).not.toBeInTheDocument();
  });

  it("uses the Semi-Admin label in the operational panel", async () => {
    render(
      <SemiAdminOperationalPanel
        order={{ id: "order-completed", status: ORDER_STATUS.IN_COMPLETED }}
        currentUserId="semi-admin-1"
        onAction={() => {}}
        onLoadCatalog={async () => ({ actions: [], unavailable_actions: [] })}
      />,
    );

    expect(await screen.findByText("Lista para entregar")).toBeInTheDocument();
  });

  it("shows nothing for a new order without tools, so that its section stays hidden", async () => {
    const onLoadCatalog = vi.fn(async () => ({ actions: [{ key: "send_to_designer" }], unavailable_actions: [] }));
    const { container } = render(
      <SemiAdminOperationalPanel
        order={{ id: "order-new", status: ORDER_STATUS.PENDING }}
        currentUserId="semi-admin-1"
        onAction={() => {}}
        onLoadCatalog={onLoadCatalog}
      />,
    );

    await waitFor(() => expect(onLoadCatalog).toHaveBeenCalledWith("order-new"));
    expect(container).toBeEmptyDOMElement();
  });

  it("still says what is missing in a new order", async () => {
    render(
      <SemiAdminOperationalPanel
        order={{ id: "order-new", status: ORDER_STATUS.PENDING }}
        onAction={() => {}}
        onLoadCatalog={async () => ({ actions: [], unavailable_actions: [{ key: "invoice_code_required", title: "Código de facturación pendiente", next_safe_step: "Caja debe registrarlo." }] })}
      />,
    );
    expect(await screen.findByText("Código de facturación pendiente:")).toBeInTheDocument();
  });
});
