import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import OrderReviewBadge from "../components/orders/OrderReviewBadge";
import OrderReviewCard from "../components/orders/OrderReviewCard";
import { groupOrderEventReviews } from "../hooks/useOrderEventReviews";
import { AUTOMATIC_REASONS } from "../utils/adminOrderActions";
import { joinChanges, listReasons } from "../utils/orderReviews";

const pendingReview = {
  order_id: "order-1",
  label: "Cambió Administración",
  count: 2,
  reviews: [
    {
      id: "review-1",
      order_id: "order-1",
      actor_name: "Admin Uno",
      created_at: "2026-06-27T10:00:00.000Z",
      changed_fields: [
        { field: "client", label: "Cliente", old_value: "Juan", new_value: "Pedro" },
      ],
    },
    {
      id: "review-2",
      order_id: "order-1",
      actor_name: "Admin Dos",
      created_at: "2026-06-27T11:00:00.000Z",
      changed_fields: [
        { field: "payment", label: "Pago", old_value: "Pendiente", new_value: "Pagado" },
      ],
    },
  ],
};

const change = (field, old_value, new_value, label = field) => ({ changed_fields: [{ field, label, old_value, new_value }] });

describe("what Administración changed in an order", () => {
  it("groups the pending ones by order, from the oldest, with who did each", () => {
    const grouped = groupOrderEventReviews([
      { ...pendingReview.reviews[1], metadata: { actor_id: "admin-2" } },
      { ...pendingReview.reviews[0], metadata: { actor_id: "admin-1" } },
    ], { "admin-1": "Admin Uno", "admin-2": "Admin Dos" });

    expect(grouped["order-1"].count).toBe(2);
    expect(grouped["order-1"].reviews.map((review) => review.actor_name)).toEqual(["Admin Uno", "Admin Dos"]);
  });

  it("marks the order in the lists", () => {
    const { rerender } = render(<OrderReviewBadge />);
    expect(screen.getByText("Cambió Administración")).toBeInTheDocument();
    rerender(<OrderReviewBadge label="Corregida" />);
    expect(screen.getByText("Corregida")).toBeInTheDocument();
  });

  it("says who, and each thing before and after, until the person says Enterado", async () => {
    const onAcknowledge = vi.fn();
    render(<OrderReviewCard pendingReview={pendingReview} onAcknowledge={onAcknowledge} />);
    expect(screen.getByRole("heading", { name: "Administración hizo 2 cambios" })).toBeInTheDocument();
    expect(screen.getByText(/^Admin Dos, /)).toBeInTheDocument();
    for (const text of ["Juan", "Pedro", "Pendiente", "Pagado"]) expect(screen.getByText(text)).toBeInTheDocument();
    expect(onAcknowledge).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Enterado" }));
    expect(onAcknowledge).toHaveBeenCalledOnce();
  });

  it("says what failed and does not ask twice", () => {
    render(<OrderReviewCard pendingReview={{ reviews: [{ ...pendingReview.reviews[0], changed_fields: [] }] }} acknowledging error="Sin conexión" />);
    expect(screen.getByRole("heading", { name: "Administración cambió esta orden" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enterado" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Sin conexión");
  });

  it("tells once what changed twice, and nothing of what ended as it was", () => {
    const values = (reviews) => joinChanges(reviews).map(({ before, after }) => [before, after]);
    expect(values([change("client", "Juan", "Pedro"), change("client", "Pedro", "Ana")])).toEqual([["Juan", "Ana"]]);
    expect(values([change("client", "Juan", "Pedro"), change("client", "Pedro", "Juan")])).toEqual([]);
    expect(values([change("order_file_url", "", "a.png"), change("order_file_url", "b.png", "")])).toEqual([["", "a.png"], ["b.png", "Se quitó"]]);
    expect(values([change("description", "Algo", null)])).toEqual([["Algo", "Sin definir"]]);
    expect(values([change("delivery_date", "2026-12-28", "2026-12-30")])[0][1]).toMatch(/30 de diciembre/);
  });

  it("gives the reason only when a person wrote it", () => {
    const because = (reason_detail) => ({ metadata: { reason_detail } });
    expect(listReasons([because("Lo pidió el cliente"), because("Lo pidió el cliente"), because(AUTOMATIC_REASONS.step.detail), {}])).toEqual(["Lo pidió el cliente"]);
  });
});
