import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SemiAdminOperationalPanel from "../components/orders/SemiAdminOperationalPanel";
import { StatusBadge } from "../components/ui/Badge";
import { ORDER_STATUS } from "../utils/constants";
import { readProjectFile } from "../test-utils/read-project-file.js";

const sellerPage = readProjectFile("src/pages/pages-seller.jsx");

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

  it("scopes the order-list badge overrides to Semi-Admin and canonical in_Completed", () => {
    // Orders table uses labelOverride; the workbench card passes the same rule as statusLabel (stage 1B).
    const override = 'labelOverride={isSemiAdmin && o.status === ORDER_STATUS.IN_COMPLETED ? "Lista para entregar" : undefined}';
    expect(sellerPage.split(override)).toHaveLength(2);
    expect(sellerPage).toContain('statusLabel={isSemiAdmin && o.status === ORDER_STATUS.IN_COMPLETED ? "Lista para entregar" : undefined}');
    expect(sellerPage).toContain("function StatusBadge({ status, type = \"status\", order = null, labelOverride })");
    expect(sellerPage).toContain("labelOverride={labelOverride}");
  });
});
