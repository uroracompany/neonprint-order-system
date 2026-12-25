import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PaymentBadge } from "../components/ui/Badge";
import { PAYMENT_STATUS } from "../utils/constants";

describe("etiquetas de pago y sincronización de detalle en Caja", () => {
  it("mantiene la etiqueta global y acepta una variante compacta explícita", () => {
    const { rerender } = render(<PaymentBadge status={PAYMENT_STATUS.PENDING} />);
    expect(screen.getByText("Pago Pendiente")).toBeInTheDocument();

    rerender(<PaymentBadge status={PAYMENT_STATUS.PENDING} labelOverride="Pendiente" />);
    expect(screen.getByText("Pendiente")).toBeInTheDocument();

    rerender(<PaymentBadge status={PAYMENT_STATUS.PARTIAL} labelOverride="Parcial" />);
    expect(screen.getByText("Parcial")).toBeInTheDocument();
  });
});
