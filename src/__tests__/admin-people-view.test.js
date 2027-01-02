import { describe, expect, it, vi } from "vitest";

vi.mock("../../supabaseClient", () => ({ supabase: {} }));

import { countClients, filterClients, getDebtors, getPurchases, getRemindUrl, presentClient, presentDebtor } from "../utils/adminClientView";
import { getRoleOptions, groupTeam, presentPerson } from "../utils/adminTeamView";

// 11 pm of the 26 in Santo Domingo; already the 27 in UTC.
const NOW = new Date("2026-12-27T03:00:00Z");
const account = (extra) => ({ id: "c1", name: "Café Aurora", phone: "8095550112", bought: 0, owed: 0, credits: 0, orders: 1, last_order_at: "2026-12-26T15:00:00Z", deleted_at: null, ...extra });
const client = (extra) => presentClient(account(extra), NOW);

describe("clients", () => {
  it("counts the days with the calendar of the shop", () => {
    expect(client().last).toBe("Hoy");
    expect(client({ last_order_at: "2026-12-26T03:30:00Z" }).last).toBe("Ayer");
    expect(client({ last_order_at: null }).last).toBe("Sin órdenes");
  });

  it("misses only who ordered often and has not come back in 45 days", () => {
    const old = { last_order_at: "2026-11-01T15:00:00Z" };
    expect(client({ ...old, orders: 3 }).isGone).toBe(true);
    expect(client({ ...old, orders: 2 }).isGone).toBe(false);
    expect(client({ last_order_at: "2026-11-12T15:00:00Z", orders: 9 }).isGone).toBe(false);
  });

  it("says a debt without amount by how many invoices it has", () => {
    expect(client({ owed: 4500 }).debt).toBe("RD$ 4,500");
    expect(client({ owed: 4500, credits: 1 }).debt).toBe("RD$ 4,500 y 1 sin monto");
    expect(client({ credits: 2 })).toMatchObject({ debt: "2 facturas", owes: true });
    expect(client()).toMatchObject({ debt: "Nada", owes: false });
  });

  it("leaves the retired ones apart, but the search finds them", () => {
    const views = [client(), client({ id: "c2", name: "Bodega Lina", phone: "8095550199", deleted_at: "2026-12-01T00:00:00Z" })];
    expect(countClients(views)).toEqual({ all: 1, gone: 0, owes: 0, retired: 1 });
    expect(filterClients(views, { filter: "all", search: "" }).map((view) => view.id)).toEqual(["c1"]);
    expect(filterClients(views, { filter: "all", search: "lina" }).map((view) => view.id)).toEqual(["c2"]);
    expect(filterClients(views, { filter: "all", search: "0199" }).map((view) => view.id)).toEqual(["c2"]);
  });

  it("adds what was bought to the month of the shop", () => {
    const months = getPurchases([{ total: 1000, sent_at: "2026-12-01T03:30:00Z" }, { total: "500", sent_at: "2026-12-20T12:00:00Z" }], NOW);
    expect(months.map(({ label, value }) => [label, value]).slice(-2)).toEqual([["Nov", 1000], ["Dic", 500]]);
    expect(months).toHaveLength(2);
    expect(getPurchases([], NOW)).toEqual([]);
  });
});

describe("who owes", () => {
  const invoice = (id, extra) => ({ id, code: `F-${id}`, billing_code: null, client_id: "c1", client_name: "Café Aurora", client_phone: "8095550112", status: "sent", balance: 1000, sent_at: "2026-12-20T15:00:00Z", order_id: `o-${id}`, ...extra });
  const credit = (id, extra) => ({ id, order_id: `o-${id}`, client_id: "c2", invoice_number: `B-${id}`, issued_at: "2026-10-01T15:00:00Z", client: { name: "Colegio Sur", phone: null }, ...extra });

  it("puts the oldest debt first and joins what is of the same client", () => {
    const debtors = getDebtors([invoice("1"), invoice("2", { status: "credit", balance: 2500, sent_at: "2026-11-26T15:00:00Z" }), invoice("3", { status: "paid", balance: 0 })], [credit("9")], [], NOW);
    expect(debtors.map(({ client: name, owed, count, days, unpriced }) => [name, owed, count, days, unpriced])).toEqual([["Colegio Sur", 0, 1, 86, 1], ["Café Aurora", 3500, 2, 30, 0]]);
    expect(presentDebtor(debtors[0])).toMatchObject({ debt: "Sin monto", age: { text: "86 días", alert: true } });
  });

  it("does not count twice a credit that already has an invoice", () => {
    const debtors = getDebtors([invoice("1", { status: "credit" })], [credit("1", { client_id: "c1" })], [], NOW);
    expect(debtors).toHaveLength(1);
    expect(debtors[0]).toMatchObject({ count: 1, owed: 1000, unpriced: 0 });
  });

  it("reminds the client at the phone they have now, not the one of the day of the invoice", () => {
    const current = { id: "c1", name: "Café Aurora SRL", phone: "8095550199" };
    expect(getDebtors([invoice("1"), invoice("2")], [], [{ id: "1", client: current }, { id: "x", client: null }], NOW)).toMatchObject([{ client: "Café Aurora SRL", phone: "8095550199", count: 2 }]);
    expect(getDebtors([invoice("1")], [], [], NOW)[0].phone).toBe(invoice("1").client_phone);
  });

  it("writes the message with the debt, and nothing without a phone", () => {
    expect(decodeURIComponent(getRemindUrl({ phone: "8095550112", owed: 3500, count: 2 }))).toContain("un balance de RD$ 3,500");
    expect(getRemindUrl({ phone: null, owed: 3500, count: 2 })).toBeNull();
  });
});

describe("the team", () => {
  const person = (extra) => presentPerson({ id: "carla", name: "Carla Ruiz", role: "designer", employment_status: true, deleted_at: null, ...extra });
  const did = (id, value, waiting) => ({ id, main: { value, text: `${value} órdenes`, move: null }, waiting });

  it("says what somebody without numbers is for, or that they cannot enter", () => {
    expect(person({ role: "admin" }).status).toBe("Ve y cambia todo");
    expect(person({ employment_status: false }).status).toBe("No puede entrar");
    expect(person({ role: "admin", deleted_at: "2026-12-01" }).status).toBe("De baja");
    expect(person({ role: "dtf_producer" })).toMatchObject({ status: "", area: "DTF", stage: "production" });
  });

  it("divides the team by department and finds by any word", () => {
    const views = [person({ id: "ana", name: "Ana", deleted_at: "2026-12-01" }), person({ id: "beto", name: "Beto", employment_status: false }), person({ id: "diego", name: "Diego", role: "ploteo_producer" }), person(), person({ id: "x", name: "Xiomara", role: "algo" })];
    const namesOf = (search) => groupTeam(views, { search }).map(({ name, people }) => [name, people.map((view) => view.name)]);
    expect(namesOf()).toEqual([["Diseño", ["Carla Ruiz", "Beto", "Ana"]], ["Producción", ["Diego"]], ["Administración", ["Xiomara"]]]);
    expect(namesOf("ruíz car")).toEqual([["Diseño", ["Carla Ruiz"]]]);
    expect(namesOf("ploteo")).toEqual([["Producción", ["Diego"]]]);
    expect(namesOf("nadie")).toEqual([]);
  });

  it("puts who did the most first, and the others beside them", () => {
    const views = [person(), person({ id: "luis", name: "Luis" }), person({ id: "nora", name: "Nora" }), person({ id: "beto", name: "Beto", employment_status: false })];
    const [design] = groupTeam(views, { numbers: [{ key: "design", people: [did("carla", 20, 1), did("luis", 40, 3), did("beto", 90)] }] });
    expect(design.people.map(({ name, did: work }) => [name, work && [work.text, Number(work.share.toFixed(2)), work.waiting]])).toEqual([
      ["Luis", ["40 órdenes", 0.44, 3]], ["Carla Ruiz", ["20 órdenes", 0.22, 1]], ["Nora", ["", 0, 0]], ["Beto", null],
    ]);
    expect(groupTeam(views)[0].people.every((view) => view.did === null)).toBe(true);
  });

  it("offers the area of before only to who still has it", () => {
    expect(getRoleOptions("designer").some(({ value }) => value === "printer")).toBe(false);
    expect(getRoleOptions("printer").at(-1)).toEqual({ value: "printer", label: "Producción" });
  });
});
