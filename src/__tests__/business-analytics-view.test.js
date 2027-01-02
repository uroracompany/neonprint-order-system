import { describe, expect, it } from "vitest";
import { COSTS, DECEMBER_WORKDAYS, makeAnalytics, makeFewAnalytics, makeNewAnalytics } from "../test-utils/business-analytics";
import { presentAnalytics } from "../utils/businessAnalyticsView";
import { formatTime, getColumns, getRange, sayPeriod, toDay, toKey, toShopDay } from "../utils/businessPeriods";
import { forecastSales } from "../utils/salesForecast";

const NOW = toDay("2026-12-16T12:00:00");
const view = (extra, period = { kind: "month", step: 0 }) => presentAnalytics(makeAnalytics(extra), period);
const keys = ({ from, to, beforeFrom, beforeEnd }) => [from, to, beforeFrom].map(toKey).concat(beforeEnd);
const sign = (of, key) => of.health.signs.find((item) => item.key === key);

describe("the periods", () => {
  it("the one before is cut at the same point", () => {
    expect(keys(getRange("week", 0, NOW))).toEqual(["2026-12-14", "2026-12-21", "2026-12-07", toDay("2026-12-09T12:00:00")]);
    expect(keys(getRange("month", 0, NOW))).toEqual(["2026-12-01", "2027-01-01", "2026-11-01", toDay("2026-11-16T12:00:00")]);
    expect(keys(getRange("quarter", -1, NOW))).toEqual(["2026-07-01", "2026-10-01", "2026-04-01", toDay("2026-07-01")]);
    expect(keys(getRange("year", 0, NOW))).toEqual(["2026-01-01", "2027-01-01", "2025-01-01", toDay("2025-12-16T12:00:00")]);
    // February does not have a day 31: nothing of March is counted twice.
    expect(getRange("month", 0, toDay("2026-03-31T10:00:00")).beforeEnd).toBe(toDay("2026-03-01"));
  });

  it("the day is the one of the shop", () => {
    expect(toKey(toShopDay(new Date("2027-01-01T02:00:00Z")))).toBe("2026-12-31");
  });

  it("each one has its columns, without Sundays", () => {
    const labels = (kind) => getColumns(getRange(kind, 0, NOW)).columns.map((column) => column.label);
    expect(labels("week")).toEqual(["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]);
    expect(labels("month")).toHaveLength(27);
    expect(labels("quarter")[1]).toBe("5");
    expect(labels("year")).toHaveLength(12);
  });

  it("is said in a sentence", () => {
    expect(["week", "month", "quarter", "year"].map((kind) => sayPeriod(getRange(kind, -1, NOW)))).toEqual(["del 7 dic al 13 dic", "en noviembre 2026", "en el trimestre 3, 2026", "en 2025"]);
    expect(sayPeriod(getRange("week", 0, NOW))).toBe("esta semana");
    expect([0, 0.01, 0.05, 0.5, 1, 1.44, null].map(formatTime)).toEqual(["1 min", "14 min", "1 h", "12 h", "1 día", "1.4 días", "Sin datos"]);
  });
});

describe("the money", () => {
  it("is added up and compared with the same part of the month before", () => {
    const { money, growth } = view();
    expect(money).toMatchObject({ billed: DECEMBER_WORKDAYS * 20000, collected: DECEMBER_WORKDAYS * 18000, average: 2000, costs: null, limit: 0 });
    // November until the 16th at noon: 12 whole days and a half one.
    expect(money.billedNote.change).toBe(Math.round((DECEMBER_WORKDAYS / 12.5 - 1) * 100));
    expect(growth[0]).toMatchObject({ name: "Hoy", tail: "contra el miércoles pasado", orders: 10, ordersMove: { text: "+5" }, billedMove: { text: "+RD$ 10,000" } });
    expect(money.methods.map(({ name }) => name)).toEqual(["Transferencia", "Efectivo"]);
  });

  it("what is owed is everything billed that has not come in", () => {
    const { money } = view();
    expect(money.owed - money.openingOwed).toBe(DECEMBER_WORKDAYS * 2000);
    expect(money.daysToCollect).toBeGreaterThan(0);
  });

  it("with the costs, says what is left and since which day", () => {
    const { money } = view({ costs: [COSTS] });
    const billed = DECEMBER_WORKDAYS * 20000;
    expect(money.costs).toMatchObject({ materials: billed * 0.4, fixed: 160000, profit: billed * 0.6 - 160000 });
    expect(money.costs.needed).toBeCloseTo(160000 / 0.6);
    // 12,000 are left each day: the 14th workday.
    expect(money.costs.coveredOn).toBe("16 de diciembre");
    // What is judged is only the part of the month that has passed.
    expect(money.costs.shareUntilNow).toBeGreaterThan(money.costs.share);
  });

  it("each month uses the costs that were written until then", () => {
    const { money } = view({ costs: [{ ...COSTS, month: "2026-10-01", payroll: 0 }, COSTS] }, { kind: "quarter", step: 0 });
    expect(money.costs.fixed).toBe(60000 + 60000 + 160000);
    expect(view({ costs: [COSTS] }, { kind: "month", step: -2 }).money.costs.fixed).toBe(160000);
    expect(view({ costs: [COSTS] }, { kind: "week", step: 0 }).money.costs.fixed).toBe(Math.round((160000 * 12) / 52));
  });

  it("shows a Sunday with orders although money was given back that day", () => {
    const days = [...makeAnalytics().days, ["2026-12-13", 5, 0, 0, -5]];
    const columns = (extra) => view(extra, { kind: "week", step: -1 }).columns.map(({ orders, collected }) => [orders, collected]);
    expect(columns({ days })).toHaveLength(7);
    expect(columns({ days }).at(-1)).toEqual([5, -5]);
    expect(columns({ days: [...makeAnalytics().days, ["2026-12-13", 0, 0, 0, 0]] })).toHaveLength(6);
  });

  it("does not charge the costs of the days before the first invoice, nor judges them with a few days", () => {
    const days = makeAnalytics().days.filter(([day]) => day >= "2026-12-14");
    const recent = view({ costs: [COSTS], billed_since: "2026-12-14", days });
    // 16 of the 27 workdays of December come from the 14th on.
    expect(recent.money.costs).toMatchObject({ fixed: Math.round((160000 * 16) / 27), since: "14 de diciembre" });
    expect(sign(recent, "profit").state).toBeNull();
    expect(recent.projection.base.average).toBe(0);
    expect(view({ costs: [COSTS] }).money.costs.since).toBeNull();
  });

  it("starts what if from the orders that have an invoice", () => {
    const days = makeAnalytics().days.map(([day, orders, , billed, collected]) => [day, orders, 2, billed, collected]);
    expect(view().projection.base.orders).toBeGreaterThan(4 * view({ days }).projection.base.orders);
  });

  it("does not compare with a period that was not all recorded", () => {
    expect(view({}, { kind: "year", step: 0 }).money.billedNote.change).toBeNull();
    expect(view({}, { kind: "year", step: -1 }).range.canGoBack).toBe(false);
    expect(view({ billed_since: "2026-12-01" }, { kind: "month", step: -1 }).money).toBeNull();
  });
});

describe("the work and the clients", () => {
  it("finds the stage that is slower than always", () => {
    const { work, health, findings } = view();
    expect(work.stages.map(({ name }) => name)).toEqual(["Diseño", "Control de caja", "Producción", "Terminación", "Entrega"]);
    expect(work.stuck.name).toBe("Producción");
    expect(findings[0]).toMatchObject({ title: "Producción es el cuello de botella", text: "Pasó de 1 día a 1.5 días. Si vuelve a lo de siempre, una orden sale en 2.5 días en vez de 3 días." });
    expect(sign({ health }, "flow")).toMatchObject({ value: "Producción", state: "care" });
  });

  it("only shows the hours in which orders come", () => {
    const { busy } = view().work;
    expect(busy.rows).toHaveLength(6);
    expect([busy.hours[0], busy.hours[1], busy.hours.find(({ name }) => name.startsWith("12")), busy.hours.at(-1)].map(({ label }) => label.replace("\u00a0", " "))).toEqual(["8 am", "9", "12 pm", "5"]);
    expect(busy.peak).toEqual({ day: "martes", hour: "11\u00a0a.\u00a0m." });
    expect(view({ busy: [[7, 20, 9]] }).work.busy.rows.at(-1).name).toBe("Domingo");
  });

  it("says on whom the business depends", () => {
    const { clients } = view();
    expect([clients.top[0].share, clients.first3, clients.back, clients.value]).toEqual([0.25, 0.4, 54, 10000]);
    expect(clients.groups.map(({ key, clients: count }) => [key, count])).toEqual([["often", 50], ["sometimes", 0], ["fresh", 0], ["leaving", 7]]);
    expect(clients.cohorts[0].back).toEqual([0.5, 0.6, null]);
  });
});

describe("what comes next", () => {
  it("follows the trend and the season", () => {
    const months = Array.from({ length: 24 }, (_, index) => ({ month: toKey(Date.UTC(2025, index, 1) / 864e5), value: 100000 * 1.02 ** index * (index % 12 === 11 ? 1.5 : 1) }));
    const ahead = forecastSales(months, 12);
    expect(ahead[0].month).toBe("2027-01-01");
    expect(ahead[0].value).toBeGreaterThan(130000);
    expect(ahead.at(-1).value).toBeGreaterThan(ahead.at(-2).value * 1.2);
    ahead.forEach(({ value, low, high }) => { expect(low).toBeLessThan(value); expect(high).toBeGreaterThan(value); });
  });

  it("closes the month and the year, and says when each area fills up", () => {
    const { projection } = view();
    expect(projection.closing).toBe(27 * 20000);
    expect(projection.hasForecast).toBe(true);
    expect(projection.months.at(-1)).toEqual({ month: "2026-12-01", value: 27 * 20000 });
    expect(projection.rooms.map(({ name, when }) => [name, when])).toEqual([["Ploteo", "Ya está al tope"], ["DTF", "Aguanta más de un año"]]);
    expect(projection.base.average).toBe(2000);
  });
});

it("a shop that has just begun does not invent anything", () => {
  const fresh = presentAnalytics(makeNewAnalytics(), { kind: "month", step: 0 });
  expect(fresh).toMatchObject({ hasMoney: false, money: null, known: 6, moneyKnown: 0, orders: 60 });
  expect(fresh.health.title).toBe("Tu negocio empieza a contarse");
  expect(fresh.health.signs.map(({ state }) => state)).toEqual([null, null, null, null, null, null]);
  expect(fresh.pace.before).toBeNull();
  expect(fresh.clients.top[0].share).toBeCloseTo(1 / 3);
  expect(fresh.projection).toMatchObject({ hasForecast: false, closing: null });
  expect(fresh.findings.map(({ key }) => key)).toEqual(["invoices", "hours"]);
});

describe("a shop with only a few orders and one invoice", () => {
  const few = presentAnalytics(makeFewAnalytics(), { kind: "month", step: 0 });

  it("counts instead of giving percents, and does not judge them", () => {
    expect(few.ordersNote.text).toBe("5 más que el mes anterior");
    expect(few.clients.totalNote.text).toBe("7 más que el mes anterior");
    expect(sign(few, "clients")).toMatchObject({ value: "8", text: "hicieron pedidos", state: null });
    expect(few.work).toMatchObject({ onTimeText: "2 de 2", onTime: null, returned: "1 de 7" });
    expect(sign(few, "onTime")).toMatchObject({ value: "2 de 2", state: null });
    expect(few.money.billedNote.change).toBeNull();
  });

  it("draws the Sunday in which an order came", () => {
    const columns = presentAnalytics(makeFewAnalytics({ days: [["2026-12-13", 1, 1, 400, 400]] }), { kind: "month", step: 0 }).columns;
    expect(columns).toHaveLength(28);
    expect(columns.find(({ name }) => name === "Domingo 13 de diciembre")).toMatchObject({ orders: 1, collected: 400 });
  });

  it("does not make a whole month, a client or an hour out of one", () => {
    expect(few.projection).toMatchObject({ closing: null, base: { average: 0 } });
    expect(few.clients).toMatchObject({ isByAmount: false, isMixed: true, top: [] });
    expect(few.work.busy.peak).toBeNull();
  });
});
