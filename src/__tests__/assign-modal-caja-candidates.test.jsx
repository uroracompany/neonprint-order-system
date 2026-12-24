import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssignModal } from "../components/ui/AssignModal";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("../../supabaseClient", () => ({ supabase: { from } }));

function makeProfilesQuery(data) {
  const filters = [];
  const query = {
    filters,
    select: vi.fn(() => query),
    eq: vi.fn((field, value) => { filters.push(["eq", field, value]); return query; }),
    or: vi.fn((expression) => { filters.push(["or", expression]); return query; }),
    is: vi.fn((field, value) => { filters.push(["is", field, value]); return query; }),
    then: (resolve, reject) => Promise.resolve({ data, error: null }).then(resolve, reject),
  };
  return query;
}

describe("AssignModal candidates for Semi-Admin Caja assignment", () => {
  beforeEach(() => from.mockReset());

  it("lists only active, non-deleted Caja profiles when self-assignment is off", async () => {
    const query = makeProfilesQuery([
      { id: "cashier-1", name: "Caja Uno", role: "quote" },
    ]);
    from.mockReturnValue(query);

    render(
      <AssignModal
        open
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        order={{ id: "order-1", client_name: "Cliente" }}
        loading={false}
        role="quote"
        filterActive
      />,
    );

    expect(await screen.findByRole("button", { name: "Caja Uno" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Yo/ })).not.toBeInTheDocument();
    expect(from).toHaveBeenCalledTimes(1);
    expect(query.filters).toContainEqual(["eq", "role", "quote"]);
    expect(query.filters).toContainEqual(["or", "employment_status.eq.true,employment_status.is.null"]);
    expect(query.filters).toContainEqual(["is", "deleted_at", null]);
  });

  it("adds active Semi-Admins and self-assignment to Caja for Semi-Admin (owner decision D1)", async () => {
    const query = makeProfilesQuery([
      { id: "cashier-1", name: "Caja Uno", role: "quote" },
    ]);
    const semiAdminQuery = makeProfilesQuery([
      { id: "semi-1", name: "Semi", role: "semi_admin" },
    ]);
    const onConfirm = vi.fn();
    from.mockReturnValueOnce(query).mockReturnValueOnce(semiAdminQuery);

    render(
      <AssignModal
        open
        onClose={vi.fn()}
        onConfirm={onConfirm}
        order={{ id: "order-1", client_name: "Cliente" }}
        loading={false}
        role="quote"
        filterActive
        allowSelfAssignment
        currentUserId="semi-1"
      />,
    );

    expect(await screen.findByRole("button", { name: "Caja Uno" })).toBeInTheDocument();
    // Oneself comes first and is chosen like anyone else.
    const people = within(screen.getByRole("group", { name: "¿Quién la va a cobrar?" })).getAllByRole("button");
    expect(people[0]).toHaveTextContent("YoSemi-Administrador");
    fireEvent.click(people[0]);
    fireEvent.click(screen.getByRole("button", { name: "Enviar a Caja" }));
    expect(onConfirm).toHaveBeenCalledWith("semi-1");
    expect(from).toHaveBeenCalledTimes(2);
    expect(query.filters).toContainEqual(["eq", "role", "quote"]);
    expect(semiAdminQuery.filters).toContainEqual(["eq", "role", "semi_admin"]);
    expect(semiAdminQuery.filters).toContainEqual(["eq", "employment_status", true]);
    expect(semiAdminQuery.filters).toContainEqual(["is", "deleted_at", null]);
  });

  it("does not keep a historical Semi-Admin quote assignee as the selected default", async () => {
    from.mockReturnValue(makeProfilesQuery([
      { id: "cashier-1", name: "Caja Uno", role: "quote" },
    ]));

    render(
      <AssignModal
        open
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        order={{ id: "order-1", client_name: "Cliente" }}
        loading={false}
        role="quote"
        filterActive
        defaultUserId="legacy-semi-1"
      />,
    );

    // The legacy Semi-Admin is never selected; the only active cashier is preselected instead.
    const cashier = await screen.findByRole("button", { name: "Caja Uno" });
    expect(cashier).toHaveAttribute("aria-pressed", "true");
    expect(cashier).toBeEnabled();
    expect(screen.getByRole("button", { name: "Enviar a Caja" })).toBeEnabled();
  });

  it("preselects the only active person of the role (F1-08)", async () => {
    from.mockReturnValue(makeProfilesQuery([
      { id: "delivery-1", name: "Entrega Uno", role: "delivery" },
    ]));

    render(
      <AssignModal open onClose={vi.fn()} onConfirm={vi.fn()} order={{ id: "order-1", client_name: "Cliente" }}
        loading={false} role="delivery" filterActive />,
    );

    expect(await screen.findByRole("button", { name: "Entrega Uno" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Enviar a Entrega" })).toBeEnabled();
  });

  it("asks to choose when there is more than one person", async () => {
    from.mockReturnValue(makeProfilesQuery([
      { id: "cashier-1", name: "Caja Uno", role: "quote" },
      { id: "cashier-2", name: "Caja Dos", role: "quote" },
    ]));

    render(
      <AssignModal open onClose={vi.fn()} onConfirm={vi.fn()} order={{ id: "order-1", client_name: "Cliente" }}
        loading={false} role="quote" filterActive />,
    );

    const people = [await screen.findByRole("button", { name: "Caja Dos" }), screen.getByRole("button", { name: "Caja Uno" })];
    people.forEach((person) => expect(person).toHaveAttribute("aria-pressed", "false"));
    expect(screen.getByRole("button", { name: "Enviar a Caja" })).toBeDisabled();
  });

  it("says who has the order now", async () => {
    from.mockReturnValue(makeProfilesQuery([
      { id: "cashier-1", name: "Caja Uno", role: "quote" },
      { id: "cashier-2", name: "Caja Dos", role: "quote" },
    ]));

    render(
      <AssignModal open onClose={vi.fn()} onConfirm={vi.fn()} order={{ id: "order-1", client_name: "Cliente" }}
        loading={false} role="quote" filterActive defaultUserId="cashier-2" currentResponsibleId="cashier-2" />,
    );

    const current = await screen.findByRole("button", { name: /Caja Dos/ });
    expect(current).toHaveTextContent("La tiene ahora");
    expect(current).toHaveAttribute("aria-pressed", "true");
  });
});
