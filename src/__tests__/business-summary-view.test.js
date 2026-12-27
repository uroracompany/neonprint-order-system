import { describe, expect, it } from "vitest";
import { makeEmptySummary, makeSummary } from "../test-utils/business-summary";
import { addMonths, compare, compareCount, getClosing, getGoalOptions, getScale, presentBusiness } from "../utils/businessSummaryView";

const heroOf = (options) => presentBusiness(makeSummary(options)).hero;
const addDays = (day, count) => new Date(Date.parse(day) + count * 864e5).toISOString().slice(0, 10);
const figure = (summary, key) => presentBusiness(summary).figures.find((item) => item.key === key);

describe("the month against its goal", () => {
  it("compares with the month before at this same date, not with all of it", () => {
    expect(heroOf().comparison).toEqual({ change: 20, text: "20% más que en noviembre, a esta misma fecha" });
  });

  it("says how the month closes at this pace and what would be missing", () => {
    // From Monday to Saturday: 14 days worked until the 16th and 13 left.
    expect(getClosing({ billed: 140000, month: "2026-12-01" }, { today: "2026-12-16", since: "2026-10-05" })).toBeCloseTo(270000);
    expect(heroOf().text).toBe("Si sigues así, cierras en RD$ 231,000 y pasas la meta.");
    expect(heroOf({ december: { goal: 300000 } }).text).toBe("Si sigues así, cierras en RD$ 231,000. Faltarían RD$ 69,000 para la meta.");
  });

  it("does not guess with less than three days", () => {
    expect(getClosing({ billed: 9000, month: "2026-12-01" }, { today: "2026-12-02", since: "2026-10-05" })).toBeNull();
    expect(getClosing({ billed: 0, month: "2026-12-01" }, { today: "2026-12-16", since: "2026-10-05" })).toBeNull();
  });

  it("counts from the first invoice when the shop started in that month", () => {
    expect(getClosing({ billed: 30000, month: "2026-12-01" }, { today: "2026-12-16", since: "2026-12-14" })).toBe(160000);
  });

  it("celebrates the goal once it is passed, and closes the months that are over", () => {
    expect(heroOf({ december: { billed: 210000 } }).text).toBe("Ya pasaste la meta por RD$ 10,000.");
    const closed = presentBusiness(makeSummary({ month: "2026-11-01", november: { goal: 160000 } }));
    expect(closed.hero.text).toBe("Faltaron RD$ 10,000 para la meta.");
    expect(closed.hero.canChangeGoal).toBe(false);
    expect(closed.isNow).toBe(false);
  });
});

describe("the figures", () => {
  it("does not say more than 100% when invoices of before were collected", () => {
    expect(figure(makeSummary(), "collected").note.text).toBe("75% de lo facturado");
    expect(figure(makeSummary({ december: { collected: 130000 } }), "collected").note.text).toBe("Con facturas de meses anteriores");
  });

  it("reads the average sale and the deliveries on time against the same days of the month before", () => {
    expect(figure(makeSummary(), "average")).toMatchObject({ value: "RD$ 4,000", note: { change: 60 } });
    expect(figure(makeSummary(), "on-time")).toMatchObject({ value: "90%", note: { text: "20 puntos más que en noviembre" } });
  });

  it("does not compare with a month that started halfway", () => {
    expect(presentBusiness(makeSummary({ since: "2026-11-10" })).hero.comparison.text).toBe("Primer mes, sin comparación todavía");
  });

  it("knows which debt is old and whose is the oldest", () => {
    expect(presentBusiness(makeSummary()).old).toMatchObject({ amount: 15000, count: 2, oldest: { client_name: "Colegio Sur" } });
    expect(presentBusiness(makeEmptySummary()).old).toBeNull();
  });
});

it("counts apart the credits that have no amount", () => {
  const text = (credits, summary = makeSummary({ credits })) => figure(summary, "owed").note.text;
  expect(text(0)).toBe("8 facturas");
  expect(text(1)).toBe("8 facturas y 1 crédito sin monto");
  expect(text(2, { ...makeEmptySummary(), credits: 2 })).toBe("2 créditos sin monto");
  expect(text(0, makeEmptySummary())).toBe("Nadie te debe");
});

it("says who is new only with two months of orders before the month ends", () => {
  const isKnown = (extra) => presentBusiness(makeSummary(extra)).buyers.isKnown;
  expect(isKnown()).toBe(true);
  expect(isKnown({ orders_since: "2026-12-08" })).toBe(false);
  expect(isKnown({ orders_since: null })).toBe(false);
  // In March, December is still the month in which everybody seemed new.
  expect(isKnown({ orders_since: "2026-12-08", today: "2027-03-20" })).toBe(false);
});

it("shows the weeks from the first one with orders, with their Monday while they are few", () => {
  const weeksOf = (counts) => presentBusiness(makeSummary({ weeks: counts.map((orders, index) => ({ week: addDays("2026-09-28", index * 7), orders })) })).weeks;
  expect(weeksOf([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 15, 27])).toEqual([
    { key: "2026-12-07", value: 15, label: "7 dic", isNow: false },
    { key: "2026-12-14", value: 27, label: "14 dic", isNow: true },
  ]);
  expect(weeksOf([0, 3, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1]).map(({ label }) => label)).toEqual(Array(11).fill(undefined));
  expect(weeksOf([0, 0])).toEqual([]);
});

it("says each amount as it is, and only rounds the part of an invoice with several areas", () => {
  const { sources } = presentBusiness(makeSummary({ by_seller: [{ key: "carla", name: "Carla Ruiz", amount: 9074.5, before: 0 }], by_work: [{ key: "ploteo", amount: 3024.8333, before: 0 }] }));
  expect([sources.seller.rows[0].text, sources.work.rows[0].text]).toEqual(["RD$ 9,074.50", "RD$ 3,025"]);
});

it("from only a few it does not make a percent, a pace or a reason", () => {
  const business = presentBusiness(makeSummary({ november: { sales: 2, delivered: 3 }, december: { billed: 400, billed_to_date: 400, sales: 1, delivered: 2, on_time: 2 } }));
  expect(business.hero.comparison).toEqual({ change: null, text: "Muy pocos para comparar" });
  expect(business.hero.text).not.toMatch(/cierras en/);
  expect(business.figures.find(({ key }) => key === "on-time")).toMatchObject({ value: "2 de 2", note: { change: null } });
  expect(business.sources.client.insight).toBe("Es una sola factura: con 10 se empieza a ver de dónde sale la venta.");
  expect(compareCount(8, 1, { tail: "que en noviembre" })).toEqual({ change: 7, isFew: true, text: "7 más que en noviembre" });
  expect(compareCount(20, 10).text).toBe("100% más");
});

describe("where the sales come from", () => {
  const { sources } = presentBusiness(makeSummary());
  it("names every row, also what has no client", () => {
    expect(sources.client.rows.map(({ name, note }) => [name, note])).toEqual([["Café Aurora", "40%"], ["Sin cliente", "10%"]]);
    expect(sources.client.insight).toBe("Estos 2 clientes hacen el 50% de tus ventas.");
  });
  it("says which work grows by its part of the sales", () => {
    expect(sources.work.insight).toBe("DTF UV es lo que más crece: pasó del 13% al 40% de la venta.");
  });
});

it("has words for a shop without invoices", () => {
  const business = presentBusiness(makeEmptySummary());
  expect(business.hasMoney).toBe(false);
  expect(business.figures.map((item) => item.value)).toEqual(["RD$ 0", "RD$ 0", "Sin ventas", "Sin entregas"]);
  expect(business.coming).toEqual(["Ene", "Feb", "Mar", "Abr", "May"]);
  expect(getGoalOptions(makeEmptySummary())).toEqual([]);
});

it("offers goals from the last whole month, rounded up", () => {
  expect(getGoalOptions(makeSummary())).toEqual([
    { label: "Igual que noviembre", value: 150000 },
    { label: "10% más", value: 165000 },
    { label: "20% más", value: 180000 },
  ]);
});

it("counts months and draws a round scale", () => {
  expect(addMonths("2026-11-01", 2)).toBe("2027-01-01");
  expect(getScale(365590)).toEqual([0, 200000, 400000]);
  expect(getScale(0).at(-1)).toBeGreaterThan(0);
  expect(compare(5, 0)).toEqual({ change: null, text: "Sin comparación todavía" });
});
