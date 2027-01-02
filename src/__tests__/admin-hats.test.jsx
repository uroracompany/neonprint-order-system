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
const seen = (order) => {
  const hats = getHats(order);
  return hats && [hats.now, hats.roles.map((role) => role.key).join(" ")];
};
const EXTERNAL = { order_design_type: "EXTERNAL_DESING", designer_id: null };

describe("the role of an order", () => {
  it("is the one of its stage, with the ones it went through", () => {
    expect(seen(at("in_Design"))).toEqual(["design", "design"]);
    expect(seen(at("in_Quote"))).toEqual(["quote", "design quote"]);
    expect(seen(at("in_Quote", AUTHORIZED))).toEqual(["quote", "design quote"]);
    expect(seen(at("in_Termination"))).toEqual(["production", "design quote production"]);
    expect(seen(at("in_Completed"))).toEqual(["delivery", "design quote production delivery"]);
    expect(getHats(at("in_Delivered"))).toMatchObject({ now: "delivery", isOver: true });
  });

  it("starts in Diseño when nobody took it there yet, whoever brought the design", () => {
    expect(seen(at("Pending"))).toEqual(["design", "design"]);
    expect(seen(at("Pending", EXTERNAL))).toEqual(["design", "design"]);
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
    expect(describeHolder(at("in_Quote", { quote_id: null }), "quote", context)).toBe("La confirma cualquiera de Control de caja");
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
    expect(getClientLock({ status: "paid" })).toMatch(/ya está confirmada/);
    expect(getClientLock({ status: "sent" })).toBe("");
  });

  it("says that the order does not move", () => {
    const order = at("in_Quote");
    const back = getCorrection("design", getHats(order), order);
    expect(back.summary.detail).toBe("La orden sigue en Control de caja. Nadie tiene que devolverla.");
    expect(back.primary.label).toBe("Volver a Control de caja");
    expect(back.actions.map((action) => action.key)).toEqual(["edit"]);
    expect(getCorrection("design", getHats(at("in_Completed")), at("in_Completed")).summary.title).toBe("Cliente, trabajo y voucher");
    expect(getCorrection("design", getHats(at("in_Delivered")), at("in_Delivered")).actions).toEqual([]);
  });
});

describe("a change of Administración in the history", () => {
  it("is told in words, with the reason only when somebody wrote it", () => {
    expect(describeAdminChange({ admin_action: "route_quote", detail: AUTOMATIC_REASONS.step.detail })).toEqual({ title: "Administración pasó la orden a Control de caja", note: "" });
    expect(describeAdminChange({ admin_action: "block_order", detail: "Falta material" })).toEqual({ title: "Administración bloqueó la orden", note: "Falta material" });
    expect(describeAdminChange({ fields: ["Cliente", "Voucher"] })).toEqual({ title: "Administración cambió la orden", note: "Cliente, Voucher" });
  });
});

describe("who has a new order", () => {
  const onChange = vi.fn();
  const show = async (personId) => act(async () => { render(<StartPicker personId={personId} userId="yo" onChange={onChange} />); });
  const press = (name) => fireEvent.click(screen.getByRole("button", { name }));
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.people.mockResolvedValue({ data: [{ id: "monica", name: "Mónica Pérez" }], error: null });
  });

  it("is of whoever creates it, without asking for people", async () => {
    await show("yo");
    press("Otra persona");
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(mocks.people).not.toHaveBeenCalled();
  });

  it("offers the designers, and goes back to oneself", async () => {
    await show(null);
    expect(mocks.people).toHaveBeenCalledWith(["designer"]);
    press(/Mónica Pérez/);
    expect(onChange).toHaveBeenLastCalledWith("monica");
    press("Yo");
    expect(onChange).toHaveBeenLastCalledWith("yo");
  });

  it("asks again when the people do not arrive", async () => {
    mocks.people.mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await show(null);
    expect(screen.getByText("No se pudo cargar la lista de personas.")).toBeInTheDocument();
    press(/Reintentar|Intentar/);
    await waitFor(() => expect(screen.getByRole("button", { name: /Mónica Pérez/ })).toBeInTheDocument());
  });
});
