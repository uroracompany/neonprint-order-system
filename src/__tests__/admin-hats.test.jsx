// The roles with which Administración works an order (ADR 0015), and where a new one starts.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ people: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: {} }));
vi.mock("../services/profilesService", () => ({ listActiveProfilesByRoles: mocks.people }));

import StartPicker from "../components/hats/StartPicker";
import { AUTHORIZED, makeQuoteOrder } from "../test-utils/quote-orders";
import { canCorrectInvoice, describeHolder, getClientLock, getCorrection, getDesignRights, getHats } from "../utils/adminHats";
import { AUTOMATIC_REASONS, describeAdminChange } from "../utils/adminOrderActions";

const at = (status, extra) => makeQuoteOrder({ status, ...extra });
const seen = (order, invoice = null) => {
  const hats = getHats(order, invoice);
  return hats && [hats.now, hats.roles.map((role) => role.key).join(" ")];
};
const EXTERNAL = { order_design_type: "EXTERNAL_DESING", designer_id: null };

describe("the role of an order", () => {
  it("is the one of its stage, with the ones it went through", () => {
    expect(seen(at("Pending"))).toEqual(["sales", "sales"]);
    expect(seen(at("in_Design"))).toEqual(["design", "sales design"]);
    expect(seen(at("in_Quote"))).toEqual(["quote", "sales design quote"]);
    expect(seen(at("in_Termination"))).toEqual(["production", "sales design quote production"]);
    expect(seen(at("in_Completed"))).toEqual(["delivery", "sales design quote production delivery"]);
    expect(getHats(at("in_Delivered"))).toMatchObject({ now: "delivery", isOver: true });
  });

  it("goes back to whoever prepared it when Caja said yes", () => {
    expect(seen(at("in_Quote", AUTHORIZED))[0]).toBe("design");
    expect(seen(at("in_Quote", { ...AUTHORIZED, ...EXTERNAL }))[0]).toBe("sales");
  });

  it("keeps Diseño to change the files that the client brought", () => {
    expect(seen(at("Pending", EXTERNAL))).toEqual(["sales", "sales design"]);
  });

  it("is none while nobody works it", () => {
    for (const extra of [{ status: "cancelled" }, { operational_status: "blocked" }, { is_archived: true }, { is_archived_admin: true }]) expect(getHats(at("in_Quote", extra))).toBeNull();
  });

  it("says who has it", () => {
    const context = { names: { monica: "Mónica Pérez", diego: "Diego Paz", ana: "Ana Gil" }, userId: "yo" };
    expect(describeHolder(at("in_Design", { designer_id: "monica" }), "design", context)).toBe("La tiene Mónica Pérez");
    expect(describeHolder(at("in_Design", { designer_id: "yo" }), "design", context)).toBe("La tienes tú");
    expect(describeHolder(at("in_Design", { designer_id: null }), "design", context)).toBe("Nadie la tiene todavía");
    expect(describeHolder(at("in_Design", { designer_id: "otra" }), "design", context)).toBe("La tiene alguien de Diseño");
    const made = (...ids) => describeHolder(at("in_Production", { order_production_assignments: ids.map((assigned_to) => ({ assigned_to })) }), "production", context);
    expect(made("diego", "diego")).toBe("La hace Diego Paz");
    expect(made("diego", "ana")).toBe("La hacen Diego Paz y Ana Gil");
    expect(made()).toBe("Nadie la hace todavía");
  });
});

describe("what a role before can still change", () => {
  it("closes each thing when it is too late for it", () => {
    expect(getDesignRights(at("in_Production"))).toMatchObject({ work: true, files: true });
    expect(getDesignRights(at("in_Completed"))).toMatchObject({ work: true, files: false });
    expect(getDesignRights(at("in_Delivered"))).toMatchObject({ work: false, files: false });
    expect(canCorrectInvoice(at("in_Quote"), { status: "sent" })).toBe(true);
    expect(canCorrectInvoice(at("in_Quote"), { status: "paid" })).toBe(false);
    expect(getClientLock({ status: "paid" })).toMatch(/ya está cobrada/);
    expect(getClientLock({ status: "sent" })).toBe("");
  });

  it("says that the order does not move", () => {
    const order = at("in_Quote");
    const back = getCorrection("sales", getHats(order), order);
    expect(back.summary.detail).toBe("La orden sigue en Caja. Nadie tiene que devolverla.");
    expect(back.primary.label).toBe("Volver a Caja");
    expect(back.actions.map((action) => action.key)).toEqual(["edit"]);
    expect(getCorrection("design", getHats(at("in_Completed")), at("in_Completed")).summary.title).toBe("Trabajo y Voucher");
    expect(getCorrection("sales", getHats(at("in_Delivered")), at("in_Delivered")).actions).toEqual([]);
  });
});

describe("a change of Administración in the history", () => {
  it("is told in words, with the reason only when somebody wrote it", () => {
    expect(describeAdminChange({ admin_action: "route_quote", detail: AUTOMATIC_REASONS.step.detail })).toEqual({ title: "Administración pasó la orden a Caja", note: "" });
    expect(describeAdminChange({ admin_action: "block_order", detail: "Falta material" })).toEqual({ title: "Administración bloqueó la orden", note: "Falta material" });
    expect(describeAdminChange({ fields: ["Cliente", "Voucher"] })).toEqual({ title: "Administración cambió la orden", note: "Cliente, Voucher" });
  });
});

describe("where a new order starts", () => {
  const onChange = vi.fn();
  const show = async (value) => act(async () => { render(<StartPicker value={value} userId="yo" onChange={onChange} />); });
  const press = (name) => fireEvent.click(screen.getByRole("button", { name }));
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.people.mockResolvedValue({ data: [{ id: "monica", name: "Mónica Pérez" }], error: null });
  });

  it("is of whoever creates it, without asking for people", async () => {
    await show({ stage: "sales", personId: "yo" });
    press("Diseño");
    expect(onChange).toHaveBeenLastCalledWith({ stage: "design", personId: "yo" });
    press("Otra persona");
    expect(onChange).toHaveBeenLastCalledWith({ stage: "sales", personId: null });
    expect(mocks.people).not.toHaveBeenCalled();
  });

  it("offers the people of that section, and forgets the one of the other", async () => {
    await show({ stage: "design", personId: null });
    expect(mocks.people).toHaveBeenCalledWith(["designer"]);
    press(/Mónica Pérez/);
    expect(onChange).toHaveBeenLastCalledWith({ stage: "design", personId: "monica" });
    press("Ventas");
    expect(onChange).toHaveBeenLastCalledWith({ stage: "sales", personId: null });
  });

  it("asks again when the people do not arrive", async () => {
    mocks.people.mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await show({ stage: "design", personId: null });
    expect(screen.getByText("No se pudo cargar la lista de personas.")).toBeInTheDocument();
    press(/Reintentar|Intentar/);
    await waitFor(() => expect(screen.getByRole("button", { name: /Mónica Pérez/ })).toBeInTheDocument());
  });
});
