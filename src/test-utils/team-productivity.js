// What admin_team_productivity answers, with invented people. NOW is the Saturday it is looked at.
export const NOW = "2026-12-26T14:00:00";
const MONTHS = ["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"];
const person = (id, name, role, department, waiting, now, before = {}) => ({ id, name, role, department, waiting, now, before });
const WEEKS = ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"];
const DAYS = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"];
const stepsOf = (starts) => (department, id, counts) => counts.map((done, index) => [department, id, starts[index], done]);
const [monthsOf, weeksOf, daysOf] = [MONTHS, WEEKS, DAYS].map(stepsOf);

export const TEAM = {
  now: NOW,
  since: "2026-06-01",
  billed_since: "2026-06-01",
  late: 2,
  waiting: { sales: 4, design: 16, quote: 5, production: 23, delivery: 11 },
  people: [
    person("carla", "Carla Ruiz", "designer", "sales", 3, { done: 60, amount: 300000, paid: 240000, bills: 58, fresh: 9 }, { done: 50, amount: 250000, paid: 250000, bills: 48, fresh: 4 }),
    person("luis", "Luis Mota", "designer", "sales", 1, { done: 40, amount: 100000, paid: 90000, bills: 40, fresh: 3 }, { done: 41, amount: 98000, paid: 98000, bills: 40 }),
    person("ivonne", "Ivonne Batista", "designer", "design", 6, { done: 50, hours: 150, timed: 50, judged: 50, good: 49 }, { done: 45, hours: 160, timed: 45, judged: 45, good: 44 }),
    person("marcos", "Marcos Peguero", "designer", "design", 10, { done: 40, hours: 100, timed: 40, judged: 40, good: 34 }, { done: 30, hours: 75, timed: 30, judged: 30, good: 28 }),
    person("belkis", "Belkis Rosario", "quote", "quote", 5, { done: 90, amount: 380000, hours: 60, timed: 90 }, { done: 80, amount: 300000, hours: 60, timed: 80 }),
    person("ramiro", "Ramiro Peña", "ploteo_producer", "production", 20, { done: 120, hours: 180, timed: 120, judged: 120, good: 118 }, { done: 110, hours: 170, timed: 110, judged: 110, good: 107 }),
    person("dariel", "Dariel Núñez", "dtf_producer", "production", 3, { done: 80, hours: 60, timed: 80, judged: 80, good: 74 }, { done: 90, hours: 60, timed: 90, judged: 90, good: 88 }),
    person("hector", "Héctor Almonte", "delivery", "delivery", 0, { done: 85, hours: 600, timed: 85, judged: 80, good: 74 }, { done: 70, hours: 600, timed: 70, judged: 68, good: 60 }),
  ],
  months: [
    ...monthsOf("sales", "carla", [30, 36, 40, 44, 52, 60]),
    ...monthsOf("sales", "luis", [28, 30, 35, 38, 43, 40]),
    ...monthsOf("design", "ivonne", [30, 34, 36, 40, 48, 50]),
    ...monthsOf("design", "marcos", [20, 22, 25, 28, 32, 40]),
    ...monthsOf("quote", "belkis", [55, 60, 66, 78, 84, 90]),
    ...monthsOf("production", "ramiro", [80, 90, 95, 100, 115, 120]),
    ...monthsOf("production", "dariel", [70, 72, 80, 84, 92, 80]),
    ...monthsOf("delivery", "hector", [50, 56, 60, 66, 75, 85]),
  ],
  weeks: [
    ...weeksOf("sales", "carla", [12, 11, 13, 14, 15, 16]),
    ...weeksOf("sales", "luis", [9, 10, 9, 11, 8, 10]),
    ...weeksOf("design", "ivonne", [11, 12, 10, 12, 13, 12]),
    ...weeksOf("design", "marcos", [7, 8, 8, 9, 10, 11]),
    ...weeksOf("quote", "belkis", [18, 20, 19, 22, 23, 24]),
    ...weeksOf("production", "ramiro", [27, 28, 26, 30, 31, 29]),
    ...weeksOf("production", "dariel", [22, 21, 20, 18, 19, 21]),
    ...weeksOf("delivery", "hector", [17, 18, 19, 21, 20, 23]),
  ],
  days: [
    ...daysOf("sales", "carla", [3, 2, 4, 1, 2, 4]),
    ...daysOf("sales", "luis", [2, 2, 1, 1, 1, 3]),
    ...daysOf("design", "ivonne", [2, 3, 2, 1, 1, 3]),
    ...daysOf("design", "marcos", [1, 2, 3, 2, 1, 2]),
    ...daysOf("quote", "belkis", [5, 4, 6, 2, 3, 4]),
    ...daysOf("production", "ramiro", [6, 5, 7, 3, 4, 4]),
    ...daysOf("production", "dariel", [4, 3, 5, 3, 2, 4]),
    ...daysOf("delivery", "hector", [4, 5, 3, 6, 1, 4]),
  ],
  printers: [
    { id: "p1", name: "Impresora 1", area: "ploteo", now: { files: 60, sold: 90000, hours: 70, stopped: 4, reason: "Falta material" }, before: { files: 50, sold: 80000, hours: 60, stopped: 0, reason: null } },
    { id: "p3", name: "Impresora 3", area: "ploteo", now: { files: 12, sold: 15000, hours: 20, stopped: 38, reason: "Máquina dañada" }, before: { files: 40, sold: 50000, hours: 50, stopped: 0, reason: null } },
    { id: "roland", name: "Roland", area: "ploteo", now: { files: 48, sold: 120000, hours: 95, stopped: 0, reason: null }, before: { files: 48, sold: 100000, hours: 90, stopped: 0, reason: null } },
  ],
  loose: [{ area: "digital", files: 40, sold: 30000 }, { area: "ploteo", files: 3, sold: 0 }],
};

/** The same shop in its first days, before it uses invoices. */
export const NEW_TEAM = {
  ...TEAM,
  since: "2026-12-21",
  billed_since: null,
  late: 0,
  waiting: { design: 2 },
  people: [person("carla", "Carla Ruiz", "designer", "sales", 0, { done: 3, fresh: 2 }), person("ivonne", "Ivonne Batista", "designer", "design", 2, { done: 3, hours: 1.5, timed: 3 }), person("ramiro", "Ramiro Peña", "ploteo_producer", "production", 0, {})],
  months: [["sales", "carla", "2026-12-01", 3], ["design", "ivonne", "2026-12-01", 3]],
  weeks: [["sales", "carla", "2026-12-21", 3], ["design", "ivonne", "2026-12-21", 3]],
  days: [["sales", "carla", "2026-12-22", 1], ["sales", "carla", "2026-12-24", 2], ["design", "ivonne", "2026-12-24", 3]],
  printers: TEAM.printers.map((printer) => ({ ...printer, now: { files: 0, sold: 0, hours: 0, stopped: 0, reason: null }, before: { files: 0, sold: 0, hours: 0, stopped: 0, reason: null } })),
  loose: [],
};
