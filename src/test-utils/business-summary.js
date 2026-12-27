// The numbers of an invented shop, as admin_business_summary gives them, for the tests of Administración.
const month = (date, extra = {}) => ({ month: date, goal: null, billed: 0, billed_to_date: 0, collected: 0, sales: 0, delivered: 0, on_time: 0, clients: 0, new_clients: 0, ...extra });

export const DECEMBER = { goal: 200000, billed: 120000, billed_to_date: 120000, collected: 90000, sales: 30, delivered: 20, on_time: 18, clients: 12, new_clients: 4 };
export const NOVEMBER = { billed: 150000, billed_to_date: 100000, collected: 140000, sales: 50, sales_to_date: 40, delivered: 40, on_time: 30, delivered_to_date: 20, on_time_to_date: 14, clients: 14, new_clients: 3 };

export const makeSummary = ({ december = {}, november = {}, ...extra } = {}) => ({
  month: "2026-12-01",
  today: "2026-12-16",
  since: "2026-10-05",
  orders_since: "2026-10-05",
  credits: 0,
  months: [month("2026-10-01", { billed: 80000, billed_to_date: 60000 }), month("2026-11-01", { ...NOVEMBER, ...november }), month("2026-12-01", { ...DECEMBER, ...december })],
  ages: [{ from: 0, amount: 30000, invoices: 6 }, { from: 31, amount: 0, invoices: 0 }, { from: 61, amount: 9000, invoices: 1 }, { from: 91, amount: 6000, invoices: 1 }],
  oldest: { client_name: "Colegio Sur", days: 104 },
  days_to_collect: 18,
  by_client: [{ key: "c1", name: "Café Aurora", amount: 48000, before: 20000 }, { key: null, name: null, amount: 12000, before: 0 }],
  by_work: [{ key: "ploteo", amount: 72000, before: 100000 }, { key: "dtf_uv", amount: 48000, before: 20000 }],
  by_seller: [{ key: "carla", name: "Carla Ruiz", amount: 90000, before: 90000 }],
  gone: [{ id: "c9", name: "Clínica Sol", phone: "8095550108", orders: 6, days: 74 }],
  weeks: [{ week: "2026-12-07", orders: 9 }, { week: "2026-12-14", orders: 4 }],
  ...extra,
});

// A shop that has not turned the invoices on.
export const makeEmptySummary = () => ({
  ...makeSummary(),
  since: null,
  months: [month("2026-12-01")],
  ages: [0, 31, 61, 91].map((from) => ({ from, amount: 0, invoices: 0 })),
  oldest: null,
  days_to_collect: null,
  by_client: [],
  by_work: [],
  by_seller: [],
  gone: [],
});
