import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
});
