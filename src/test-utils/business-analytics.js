// The numbers of an invented shop, as admin_business_analytics gives them, for the tests of Analítica: today is Wednesday,
// December 16th 2026 at noon, and it sold the same every workday since October 2025.
import { countWorkdays, isWorkday, toDay, toKey } from "../utils/businessPeriods";

const TODAY = toDay("2026-12-16");
const SINCE = toDay("2025-10-01");
export const COSTS = { month: "2026-12-01", payroll: 100000, rent: 40000, power: 15000, other: 5000, materials_share: 0.4 };

export function makeDays(since = SINCE, { invoices = true } = {}) {
  const days = [];
  for (let day = since; day <= TODAY; day += 1) if (isWorkday(day)) days.push([toKey(day), 10, ...(invoices ? [10, 20000, 18000] : [0, 0, 0])]);
  return days;
}

const stage = (name, time, usual, waiting = 2) => ({ stage: name, time, usual, waiting });
const work = (extra) => ({ lead: 3, delivered: 100, dated: 100, on_time: 92, finished: 100, repeated: 4, ...extra });
const sameWeeks = (files, count) => Object.fromEntries(Array.from({ length: count }, (_, week) => [week, files]));

export const makeAnalytics = (extra = {}) => ({
  now: "2026-12-16T12:00:00",
  since: "2025-10-01",
  billed_since: "2025-10-01",
  days: makeDays(),
  // The same days until noon: half of what a whole one has.
  same_hour: ["2025-12-16", "2026-09-16", "2026-11-16", "2026-12-09"].map((day) => [day, 5, 5, 10000, 9000]),
  costs: [],
  methods: [{ method: "cash", amount: 100000 }, { method: "transfer", amount: 152000 }],
  work: { now: work(), before: work({ lead: 4, on_time: 80 }) },
  open: 30,
  late: 3,
  stages: [stage("Pending", null, null, 0), stage("in_Design", 0.5, 0.5), stage("in_Quote", 0.2, 0.2), stage("in_Production", 1.5, 1), stage("in_Termination", 0.3, 0.3), stage("in_Completed", 0.5, 0.5)],
  lead_weeks: ["2026-11-30", "2026-12-07", "2026-12-14"].map((week) => ({ week, half: 3, most: 5 })),
  busy: [[1, 9, 12], [2, 11, 40], [7, 10, 0]],
  printers: [{ area: "ploteo", name: "Roland", weeks: { 0: 10, 1: 10, 2: 10, 3: 10, 9: 20, 10: 20, 11: 20 } }],
  areas: [{ area: "ploteo", weeks: sameWeeks(20, 52) }, { area: "dtf", weeks: { ...sameWeeks(10, 52), 40: 40, 41: 40, 42: 40 } }],
  people: [{ name: "Mónica Pérez", area: null, done: 40, before: 20, time: 0.5 }, { name: "Ramiro Peña", area: "ploteo", done: 4, before: 0, time: 1 }],
  buyers: { now: { total: 60, fresh: 6 }, before: { total: 50, fresh: 4 } },
  client_months: ["2026-10-01", "2026-11-01", "2026-12-01"].map((month) => ({ month, total: 60, fresh: 6 })),
  year: { clients: 100, orders: 400, amount: 1000000, top: [{ name: "Café Aurora", amount: 250000, orders: 50 }, { name: "Colegio Sur", amount: 100000, orders: 20 }], first_3: { amount: 400000, orders: 80 }, first_10: { amount: 600000, orders: 150 } },
  groups: [{ key: "often", clients: 50, amount: 800000, orders: 300 }, { key: "leaving", clients: 7, amount: 120000, orders: 60 }],
  cohorts: [{ month: "2026-09-01", clients: 10, back_30: 5, back_60: 6, back_90: null }],
  ...extra,
});

/** A shop that began last week and has not made any invoice. */
export const makeNewAnalytics = () => {
  const nothing = { lead: null, delivered: 0, dated: 0, on_time: 0, finished: 0, repeated: 0 };
  return makeAnalytics({
    since: "2026-12-10",
    billed_since: null,
    days: makeDays(toDay("2026-12-10"), { invoices: false }),
    same_hour: [["2026-12-09", 0, 0, 0, 0]],
    methods: [],
    work: { now: nothing, before: nothing },
    stages: [stage("in_Design", null, null, 4)],
    people: [],
    year: { clients: 5, orders: 9, amount: 0, top: [{ name: "Café Aurora", amount: 0, orders: 3 }], first_3: { amount: 0, orders: 6 }, first_10: { amount: 0, orders: 9 } },
    groups: [{ key: "fresh", clients: 5, amount: 0, orders: 9 }],
  });
};

/** A shop that writes down its first orders: six in two months, and only one with an invoice. */
export const makeFewAnalytics = (extra = {}) => makeAnalytics({
  since: "2026-10-05",
  billed_since: "2026-12-14",
  days: [["2026-10-05", 1, 0, 0, 0], ["2026-12-03", 4, 0, 0, 0], ["2026-12-14", 1, 1, 400, 400]],
  same_hour: ["2026-09-16", "2026-11-16", "2026-12-09"].map((day) => [day, 0, 0, 0, 0]),
  work: { now: work({ delivered: 6, dated: 2, on_time: 2, finished: 7, repeated: 1 }), before: work({ delivered: 1, dated: 1, on_time: 1, finished: 1, repeated: 0 }) },
  busy: [[1, 10, 2], [2, 11, 1]],
  printers: [{ area: "digital", name: "Digital", weeks: { 0: 40 } }, { area: "ploteo", name: "Roland", weeks: { 0: 5, 1: 2 } }],
  buyers: { now: { total: 8, fresh: 8 }, before: { total: 1, fresh: 1 } },
  year: { clients: 5, orders: 6, amount: 400, top: [{ name: "Café Aurora", amount: 400, orders: 1 }, { name: "Colegio Sur", amount: 0, orders: 4 }], first_3: { amount: 400, orders: 6 }, first_10: { amount: 400, orders: 6 } },
  ...extra,
});

export const DECEMBER_WORKDAYS = countWorkdays(toDay("2026-12-01"), TODAY + 1);
