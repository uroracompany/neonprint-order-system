import { describe, expect, it } from "vitest";
import { NEW_TEAM, TEAM } from "../test-utils/team-productivity";
import { formatWorkTime, presentProductivity } from "../utils/teamProductivityView";

const MONTH = { kind: "month", step: 0 };
const view = (change) => presentProductivity({ ...TEAM, ...change }, MONTH);
const of = (key, seen = view()) => seen.departments.find((department) => department.key === key);
const valuesOf = (key, seen) => Object.fromEntries(of(key, seen).figures.map(({ label, value }) => [label, value]));

describe("the productivity of the team", () => {
  it("says the time in minutes, in hours and in days of ten hours of work", () => {
    expect([0.001, 0.5, 3.42, 9.98, 15].map(formatWorkTime)).toEqual(["Menos de 1 min", "30 min", "3.4 h", "10 h", "1.5 días"]);
  });

  it("adds up a department from its people", () => {
    expect(of("sales")).toMatchObject({ done: "100 órdenes", perPerson: "50", move: { change: 10 }, best: { name: "Carla Ruiz", of: "60%" } });
    expect(valuesOf("sales")).toEqual({ Vendido: "RD$ 400,000", "Venta promedio": "RD$ 4,082", "Clientes nuevos": "12", "Ya cobrado": "83%" });
    expect(of("production")).toMatchObject({ done: "200 archivos", time: "1.2 h", good: "96%" });
    expect(of("sales").time).toBe("—");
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

  it("shows six months, the last one of now", () => {
    expect(of("sales").months.map(({ label, value }) => `${label} ${value}`)).toEqual(["Jul 58", "Ago 66", "Sep 75", "Oct 82", "Nov 95", "Dic 100"]);
    expect(of("sales").months.at(-1).isNow).toBe(true);
  });

  describe("in the first days", () => {
    const early = presentProductivity(NEW_TEAM, MONTH);

    it("shows no money, no comparison and only the months that were recorded", () => {
      expect(early.range.hasBefore).toBe(false);
      expect(Object.keys(valuesOf("sales", early))).toEqual(["Órdenes", "Clientes nuevos", "Esperan en Ventas"]);
      expect(of("sales", early).months).toHaveLength(1);
      expect(of("sales", early).figures[0].note.text).toBe("Sin comparación todavía");
      expect(early.printers.measures.map(({ key }) => key)).toEqual(["files"]);
    });

    it("does not judge what nobody has judged, nor a pace of three orders", () => {
      expect(of("design", early)).toMatchObject({ good: "—", time: "30 min", best: { of: "3 de 3", isAlone: true } });
      expect(of("design", early).figures.at(-1)).toMatchObject({ value: "2", note: { text: "Se están trabajando" } });
      expect(of("production", early)).toMatchObject({ perPerson: "—", best: undefined });
    });
  });
});
