import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ people: null }));
vi.mock("../hooks/useRolePeople", () => ({ useRolePeople: () => mocks.people }));

import PassOrderWindow from "../components/designer/PassOrderWindow";

const order = { id: "9f3a409f-1111-4111-8111-111111111111", status: "in_Design", client_name: "Boutique Lía" };
const button = (name) => screen.getByRole("button", { name });
const open = async () => {
  const onConfirm = vi.fn();
  await act(async () => { render(<PassOrderWindow order={order} userId="yo" onClose={vi.fn()} onConfirm={onConfirm} />); });
  return onConfirm;
};
beforeEach(() => { mocks.people = { list: [{ id: "yo", name: "Ana Gil" }, { id: "luis", name: "Luis Mota" }], failed: false, retry: vi.fn() }; });

it("gives the order to another designer, never to oneself, with what they have to know", async () => {
  const onConfirm = await open();
  expect(screen.queryByRole("button", { name: /Ana Gil/ })).not.toBeInTheDocument();
  expect(button("Pasar orden")).toBeDisabled();
  fireEvent.click(button(/Luis Mota/));
  fireEvent.change(screen.getByRole("textbox", { name: "Nota (opcional)" }), { target: { value: " Viene a las 3 " } });
  fireEvent.click(button("Pasar orden"));
  expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: "luis" }), "Viene a las 3");
});

it("says so when there is nobody else", async () => {
  mocks.people.list = [{ id: "yo", name: "Ana Gil" }];
  await open();
  expect(screen.getByText("No hay nadie más activo en Diseño.")).toBeInTheDocument();
  expect(button("Pasar orden")).toBeDisabled();
});
