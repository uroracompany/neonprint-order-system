import { describe, expect, it } from "vitest";
import { NEW_TEAM, TEAM } from "../test-utils/team-productivity";
import { formatWorkTime, presentProductivity } from "../utils/teamProductivityView";

const MONTH = { kind: "month", step: 0 };
const view = (change) => presentProductivity({ ...TEAM, ...change }, MONTH);
const of = (key, seen = view()) => seen.departments.find((department) => department.key === key);
const factsOf = (key, seen) => Object.fromEntries(of(key, seen).facts.map(({ label, value }) => [label, value]));
const valuesOf = (key, seen) => Object.fromEntries(of(key, seen).figures.map(({ label, value }) => [label, value]));

describe("the productivity of the team", () => {
  it("says which part of a department people of other departments did", () => {
    const helper = { id: "jefa", name: "Rosa Gil", role: "admin", waiting: 0, before: {} };
    const people = [...TEAM.people, { ...helper, department: "sales", now: { done: 3, amount: 5000.5, bills: 3 } }, { ...helper, department: "design", now: { done: 1 } }];
    expect(["sales", "design", "delivery"].map((key) => of(key, view({ people })).guests)).toEqual(["RD$ 5,000.50", "1 orden", ""]);
  });

  it("says the time in minutes, in hours and in days of ten hours of work", () => {
    expect([0.001, 0.5, 3.42, 9.98, 15].map(formatWorkTime)).toEqual(["Menos de 1 min", "30 min", "3.4 h", "10 h", "1.5 días"]);
  });

  it("adds up a department from its people", () => {
    expect(of("sales")).toMatchObject({ move: { change: 10 }, best: { name: "Carla Ruiz", says: "el 60% de las órdenes" } });
    expect(valuesOf("sales")).toEqual({ Vendido: "RD$ 400,000", "Venta promedio": "RD$ 4,082", "Clientes nuevos": "12", "Ya cobrado": "83%" });
    expect(factsOf("sales")).toEqual({ Vendido: "RD$ 400,000", "Ya cobrado": "83%", "Le esperan": "4" });
    expect(factsOf("quote")).toEqual({ Tardan: "40 min", "Por persona": "90", "Le esperan": "5" });
    expect(factsOf("production")).toEqual({ Tardan: "1.2 h", "Bien hechos": "96%", "Le esperan": "23" });
  });

  it("says of Ventas what it sold and of the others how much they finished, each against the same thing of before", () => {
    expect(of("sales").main).toMatchObject({ value: 400000, text: "RD$ 400,000", move: { text: "15% más" } });
    expect(of("sales").people.map(({ main }) => [main.text, main.move.text])).toEqual([["RD$ 300,000", "20% más"], ["RD$ 100,000", "2% más"]]);
    expect(of("production").main).toMatchObject({ text: "200 archivos", move: { text: "Igual" } });
  });

  it("puts each person beside the average of the ones who worked", () => {
    const { people, average } = of("sales");
    expect(people.map(({ values }) => values.amount.text)).toEqual(["RD$ 300,000", "RD$ 100,000"]);
    expect(average).toMatchObject({ done: "50", amount: "RD$ 200,000", average: "RD$ 4,082", fresh: "6" });
  });

  it("says how long what waits takes at the pace of the last two months, whatever period is seen", () => {
    expect(of("design").backlog).toBe("5 días de trabajo");
    expect(of("quote").backlog).toBe("1 día de trabajo");
    expect(presentProductivity(TEAM, { kind: "week", step: 0 }).departments[1].backlog).toBe("5 días de trabajo");
    expect(of("design", view({ waiting: { design: 900 } })).backlog).toBe("Más de 60 días de trabajo");
    const idle = of("design", view({ waiting: {} }));
    expect(idle.backlog).toBe("");
    expect(idle.figures.at(-1).note.text).toBe("Nada espera");
  });

  it("names who had the most work sent back", () => {
    expect(of("design").again).toEqual({ name: "Marcos Peguero", count: 6, of: 40 });
    expect(of("quote").again).toBeNull();
  });

  it("orders the stops of the printers and keeps apart what has no printer", () => {
    const { stops, apart, unknown, measures } = view().printers;
    expect(stops.map(({ name, text, note }) => [name, text, note])).toEqual([["Impresora 3", "38 h", "Máquina dañada"], ["Impresora 1", "4 h", "Falta material"]]);
    expect(apart).toEqual([{ name: "Digital", files: "40 archivos", sold: "RD$ 30,000" }]);
    expect(unknown).toBe(3);
    expect(measures.map(({ label }) => label)).toEqual(["Archivos", "Genera", "Horas"]);
    expect(valuesOf("production")["Máquinas paradas"]).toBe("42 h");
  });

  describe("the chart of what was done", () => {
    const say = (key, seen) => of(key, seen).steps.map(({ label, text }) => `${label} ${text}`.trim());

    it("shows six months, the last one of now", () => {
      expect(view().history).toMatchObject({ title: "Mes a mes", missing: 0 });
      expect(say("sales")).toEqual(["Jul 58", "Ago 66", "Sep 75", "Oct 82", "Nov 95", "Dic 100"]);
      expect(of("sales").steps.at(-1).isNow).toBe(true);
      expect(of("sales").people[0].steps.at(-1).text).toBe("60");
    });

    it("goes by weeks until there are three months, and says how many are missing", () => {
      const seen = view({ since: "2026-11-20" });
      expect(seen.history).toMatchObject({ title: "Semana a semana", missing: 1 });
      expect(say("sales", seen)).toEqual(["16 nov 21", "23 nov 21", "30 nov 22", "7 dic 25", "14 dic 23", "21 dic 26"]);
      expect(say("sales", view({ since: "2026-12-08" }))).toEqual(["7 dic 25", "14 dic 23", "21 dic 26"]);
    });

    it("shows the days of a week, without a number for the ones that have not come", () => {
      const seen = presentProductivity({ ...TEAM, now: "2026-12-24T10:00:00", days: TEAM.days.filter(([, , day]) => day <= "2026-12-24") }, { kind: "week", step: 0 });
      expect(seen.history).toMatchObject({ title: "Día a día", missing: 0 });
      expect(say("sales", seen)).toEqual(["Lun 5", "Mar 4", "Mié 5", "Jue 2", "Vie", "Sáb"]);
      expect(of("sales", seen).steps.findIndex(({ isNow }) => isNow)).toBe(3);
    });

    it("adds the Sunday only when somebody worked", () => {
      const seen = (days) => presentProductivity({ ...TEAM, now: "2026-12-27T19:00:00", days: [...TEAM.days, ...days] }, { kind: "week", step: 0 });
      expect(say("sales", seen([]))).toHaveLength(6);
      expect(say("sales", seen([["sales", "carla", "2026-12-27", 1]])).at(-1)).toBe("Dom 1");
    });
  });

  it("divides what was sold, what came back, what was late and the areas", () => {
    const partsOf = ({ parts }) => parts.map(({ name, text }) => `${name}: ${text}`);
    expect(partsOf(of("sales").split)).toEqual(["Cobrado: RD$ 330,000", "Por cobrar: RD$ 70,000"]);
    expect(of("sales").split.center).toEqual({ value: "83%", label: "cobrado" });
    expect(partsOf(of("design").split)).toEqual(["Bien: 83 órdenes", "Devueltas: 7 órdenes"]);
    expect(partsOf(of("delivery").split)).toEqual(["A tiempo: 74 órdenes", "Tarde: 6 órdenes"]);
    expect(of("quote").split).toBeNull();
    expect(view().printers.areas.map(({ name, value }) => [name, value])).toEqual([["Ploteo", 123], ["Digital", 40]]);
  });

  describe("in the first days", () => {
    const early = presentProductivity(NEW_TEAM, MONTH);

    it("shows no money, no comparison and the days of the week", () => {
      expect(early.range.hasBefore).toBe(false);
      expect(Object.keys(valuesOf("sales", early))).toEqual(["Órdenes", "Clientes nuevos", "Esperan en Ventas"]);
      expect(early.history).toMatchObject({ title: "Día a día", missing: 2 });
      expect(of("sales", early).steps.map(({ value }) => value)).toEqual([0, 1, 0, 2, 0, 0]);
      expect(of("sales", early).split).toBeNull();
      expect(early.printers.areas).toEqual([]);
      expect(factsOf("sales", early)).toEqual({ "Clientes nuevos": "2", "Por persona": "3", "Le esperan": "0" });
      expect(of("sales", early).main).toEqual({ value: 3, text: "3 órdenes", move: null });
      expect(of("sales", early).figures[0].note.text).toBe("Sin comparación todavía");
      expect(early.printers.measures.map(({ key }) => key)).toEqual(["files"]);
    });

    it("does not judge what nobody has judged, nor a pace of three orders", () => {
      expect(of("design", early)).toMatchObject({ best: { says: "3 de 3 órdenes", isAlone: true } });
      expect(factsOf("design", early)).toEqual({ Tardan: "30 min", "Bien hechos": "—", "Le esperan": "2" });
      expect(of("design", early).figures.at(-1)).toMatchObject({ value: "2", note: { text: "Se están trabajando" } });
      expect(of("production", early)).toMatchObject({ main: { value: 0, text: "" }, best: undefined });
    });
  });
});
