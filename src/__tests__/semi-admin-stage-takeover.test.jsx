import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import StageTakeoverReasonModal from "../components/orders/StageTakeoverReasonModal";
import { needsStageTakeoverReason } from "../utils/semiAdminStageTakeover";

describe("semi_admin stage takeover (owner decision D5)", () => {
  const order = { id: "abcdef12-0000-0000-0000-000000000000", client_name: "Cliente", designer_id: "designer-1", quote_id: null, delivery_id: "semi-1" };

  it("asks for a reason only when another person loses the stage", () => {
    expect(needsStageTakeoverReason(order, "design", "semi-1", "semi-1")).toBe(true);
    expect(needsStageTakeoverReason(order, "design", "designer-2", "semi-1")).toBe(true);
    expect(needsStageTakeoverReason(order, "design", "designer-1", "semi-1")).toBe(false);
    expect(needsStageTakeoverReason(order, "quote", "quote-1", "semi-1")).toBe(false);
    expect(needsStageTakeoverReason(order, "delivery", "delivery-1", "semi-1")).toBe(false);
    expect(needsStageTakeoverReason(order, "production", "semi-1", "semi-1")).toBe(false);
    expect(needsStageTakeoverReason(null, "design", "semi-1", "semi-1")).toBe(false);
  });

  it("confirms only with a reason of at least 10 characters", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<StageTakeoverReasonModal open stage="design" order={order} onClose={vi.fn()} onConfirm={onConfirm} />);

    expect(screen.getByText("Orden #ABCDEF12 · Cliente")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Cambiar responsable" });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Motivo del cambio"), "Urgente");
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Motivo del cambio"), " hoy mismo");
    expect(button).toBeEnabled();
    await user.click(button);
    expect(onConfirm).toHaveBeenCalledWith("Urgente hoy mismo");
  });
});
