// The numbers of Inicio in words, for the owner of the shop. The components only draw this. `summary`: admin_business_summary.
import { formatMoney } from "./money";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const SHOWN_MONTHS = 6;
// With fewer days, a good one would change too much how the month seems to close.
const DAYS_TO_KNOW_THE_PACE = 3;
export const LOST_AFTER_DAYS = 45;
// A percent of fewer things than these says nothing: from 1 to 5 orders is 400%.
export const FEW = 10;
// Before this, everybody is a new client of the system, although they have been buying for years.
export const DAYS_TO_KNOW_CLIENTS = 60;
// With a name under each one, no more weeks than these fit.
const NAMED_WEEKS = 8;

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const partsOf = (month) => month.split("-").map(Number);
/** "diciembre" from "2026-12-01". */
export const getMonthName = (month) => MONTHS[partsOf(month)[1] - 1];
/** "Diciembre 2026". */
export const getMonthTitle = (month) => `${capitalize(getMonthName(month))} ${partsOf(month)[0]}`;
/** "Dic". */
export const getMonthLabel = (month) => capitalize(getMonthName(month).slice(0, 3));
export const addMonths = (month, count) => {
  const [year, number] = partsOf(month);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 10);
};

export const formatPercent = (value) => `${Math.round(value * 100)}%`;
/** "92%", or "2 de 3" when there are only a few. */
export const formatShare = (part, all) => (all < FEW ? `${part} de ${all}` : formatPercent(part / all));
/** "12 mil", for the scale of a chart. */
export const formatThousands = (value) => {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))} M`;
  return value >= 1000 ? `${Number((value / 1000).toFixed(1)).toLocaleString("en-US")} mil` : String(Math.round(value));
};
export const countOf = (count, one, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
/** An amount that is only said: "RD$ 243,000". */
export const roundThousands = (value) => formatMoney(Math.abs(value) >= 10_000 ? Math.round(value / 1000) * 1000 : Math.round(value));

/** The lines of the scale of a chart: from 0 to the first round number over the highest one, `lines` of them at most. */
export function getScale(highest, lines = 3) {
  const rough = Math.max(highest, 1) / lines;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((times) => times * size).find((value) => value >= rough);
  return Array.from({ length: Math.max(2, Math.ceil(highest / step)) + 1 }, (_, index) => index * step);
}

// From Monday to Saturday. Holidays are not known.
function countWorkdays(from, to) {
  let count = 0;
  for (let day = Date.parse(`${from}T00:00:00Z`); day <= Date.parse(`${to}T00:00:00Z`); day += 86_400_000) count += new Date(day).getUTCDay() ? 1 : 0;
  return count;
}

const getLastDay = (month) => new Date(Date.parse(`${addMonths(month, 1)}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** How the month would close with what is billed each day; null when it is too soon to know. */
export function getClosing({ billed, sales, month }, { today, since }) {
  if (!since || !(billed > 0) || sales < FEW) return null;
  const worked = countWorkdays(since > month ? since : month, today);
  if (worked < DAYS_TO_KNOW_THE_PACE) return null;
  const left = countWorkdays(today, getLastDay(month)) - countWorkdays(today, today);
  return (billed / worked) * (worked + left);
}

/**
 * { change, text }: how much something moved. `points`: they are percentages. `of`: how many invoices or orders `before` comes from.
 * Without anything before, or with only a few, `change` is null.
 */
export function compare(now, before, { points = false, tail = "", of = FEW } = {}) {
  if (!(before > 0)) return { change: null, text: "Sin comparación todavía" };
  if (of < FEW) return { change: null, text: "Muy pocos para comparar" };
  const change = Math.round((points ? now - before : now / before - 1) * 100);
  const amount = `${Math.abs(change)}${points ? (Math.abs(change) === 1 ? " punto" : " puntos") : "%"}`;
  return { change, text: `${change === 0 ? "Igual" : `${amount} ${change > 0 ? "más" : "menos"}`} ${tail}`.trim() };
}

/** The same of something that is counted. From only a few it says how many more; then `isFew`, because `change` is not a percent. */
export function compareCount(now, before, { tail = "" } = {}) {
  if (before >= FEW) return compare(now, before, { tail });
  const change = now - before;
  return { change, isFew: true, text: `${change === 0 ? "Igual" : `${Math.abs(change)} ${change > 0 ? "más" : "menos"}`} ${tail}`.trim() };
}

function getHero({ month, before, isNow, summary }) {
  const name = getMonthName(month.month);
  const { billed } = month;
  const goal = Number(month.goal) || 0;
  const closing = isNow ? getClosing(month, summary) : null;
  const pace = closing ? `Si sigues así, cierras en ${roundThousands(closing)}` : "";
  let text;
  if (!goal) text = pace ? `${pace}.` : isNow ? "Con una meta sabes cada día si vas bien o si falta vender más." : "Este mes no tuvo meta.";
  else if (billed >= goal) text = `${isNow ? "Ya pasaste" : "Pasaste"} la meta por ${formatMoney(billed - goal)}.`;
  else if (!isNow) text = `Faltaron ${formatMoney(goal - billed)} para la meta.`;
  else if (!closing) text = `Faltan ${formatMoney(goal - billed)} para la meta.`;
  else text = closing >= goal ? `${pace} y pasas la meta.` : `${pace}. Faltarían ${roundThousands(goal - closing)} para la meta.`;
  const comparison = before
    ? compare(billed, isNow ? before.billed_to_date : before.billed, { of: before.sales, tail: `que en ${getMonthName(before.month)}${isNow ? ", a esta misma fecha" : ""}` })
    : { change: null, text: "Primer mes, sin comparación todavía" };
  return { title: `Facturado en ${name}`, amount: formatMoney(billed), comparison, goal, share: goal ? billed / goal : 0, text, canChangeGoal: isNow };
}

// In a month also the invoices of before are collected, so it may be more than what was billed.
function describeCollected({ collected, billed }) {
  if (!billed) return "Todavía no hay facturas";
  return collected > billed ? "Con facturas de meses anteriores" : `${formatPercent(collected / billed)} de lo facturado`;
}

/** "2 facturas y 1 crédito sin monto": the credits of before the invoices have no amount. */
const describeOwed = ({ count, credits }) => [count && countOf(count, "factura"), credits && `${countOf(credits, "crédito")} sin monto`].filter(Boolean).join(" y ") || "Nadie te debe";

function getFigures({ month, before: last, isNow, owed }) {
  // The month of now is compared with the same days of the one before, as in Analítica.
  const before = last && isNow ? { ...last, billed: last.billed_to_date, sales: last.sales_to_date, delivered: last.delivered_to_date, on_time: last.on_time_to_date } : last;
  const name = getMonthName(month.month);
  const average = month.sales ? month.billed / month.sales : 0;
  const { delivered, on_time: onTime } = month;
  const tail = before ? `que en ${getMonthName(before.month)}` : "";
  return [
    { key: "collected", icon: "cash", label: `Cobrado en ${name}`, value: formatMoney(month.collected), note: { change: null, text: describeCollected(month) } },
    { key: "owed", icon: "receipt", label: "Por cobrar hoy", value: formatMoney(owed.amount), note: { change: null, text: describeOwed(owed) } },
    { key: "average", icon: "orders", label: "Venta promedio", value: average ? formatMoney(Math.round(average)) : "Sin ventas", note: average ? compare(average, before?.sales ? before.billed / before.sales : 0, { tail, of: before?.sales }) : { change: null, text: "Por factura" } },
    {
      key: "on-time",
      icon: "clock",
      label: "Entregadas a tiempo",
      value: delivered ? formatShare(onTime, delivered) : "Sin entregas",
      note: delivered < FEW ? { change: null, text: `Con fecha, en ${name}` } : compare(onTime / delivered, before?.delivered ? before.on_time / before.delivered : 0, { points: true, tail, of: before?.delivered }),
    },
  ];
}

const AGE_NAMES = { 0: "0 a 30 días", 31: "31 a 60 días", 61: "61 a 90 días", 91: "Más de 90" };
const getAges = (ages) => ages.map(({ from, amount, invoices }) => ({ key: String(from), name: AGE_NAMES[from], value: amount, text: formatMoney(amount), note: invoices ? countOf(invoices, "factura") : "Ninguna" }));

const WORK_NAMES = { digital: "Digital", ploteo: "Ploteo", dtf: "DTF", dtf_textil: "DTF Textil", dtf_uv: "DTF UV", dtf_sticker: "DTF Stickers" };
export const SOURCES = [
  { value: "client", label: "Cliente" },
  { value: "work", label: "Trabajo" },
  { value: "seller", label: "Vendedor" },
];

function getInsight(kind, rows, { billed, sales, before }) {
  if (!rows.length || !billed) return "Aquí verás de dónde sale el dinero del mes.";
  if (sales < FEW) return `${sales === 1 ? "Es una sola factura" : `Son solo ${sales} facturas`}: con ${FEW} se empieza a ver de dónde sale la venta.`;
  const [first] = rows;
  if (kind === "client") {
    const share = formatPercent(rows.reduce((total, row) => total + row.amount, 0) / billed);
    return rows.length > 1 ? `Estos ${rows.length} clientes hacen el ${share} de tus ventas.` : `${first.name} hace el ${share} de tus ventas.`;
  }
  if (kind === "seller") return `${first.name} hizo el ${formatPercent(first.amount / billed)} de las ventas del mes.`;
  const growing = before?.sales >= FEW
    ? rows.map((row) => ({ ...row, was: row.before / before.billed, is: row.amount / billed })).sort((a, b) => (b.is - b.was) - (a.is - a.was))[0]
    : null;
  return growing && growing.was > 0 && growing.is - growing.was >= 0.01
    ? `${growing.name} es lo que más crece: pasó del ${formatPercent(growing.was)} al ${formatPercent(growing.is)} de la venta.`
    : `${first.name} es lo que más se vende.`;
}

function getSources(summary, context) {
  const { billed } = context;
  const name = {
    client: (row) => row.name || "Sin cliente",
    work: (row) => WORK_NAMES[row.key] || "Sin archivos",
    seller: (row) => row.name || "Sin vendedor",
  };
  // An invoice with several areas is shared among them, so only that part is said without cents.
  const say = (value, amount) => formatMoney(value === "work" ? Math.round(amount) : amount);
  return Object.fromEntries(SOURCES.map(({ value }) => {
    const rows = (summary[`by_${value}`] || []).map((row) => ({ ...row, name: name[value](row) }));
    return [value, {
      rows: rows.map((row) => ({ key: row.key || "none", name: row.name, value: row.amount, text: say(value, row.amount), note: billed ? formatPercent(row.amount / billed) : "" })),
      insight: getInsight(value, rows, context),
    }];
  }));
}

// Whether there were already enough orders before that month ended to tell who was new in it.
const isKnown = ({ today, orders_since: since }, month) => {
  const last = getLastDay(month);
  return Boolean(since) && (Date.parse(last < today ? last : today) - Date.parse(since)) / 86_400_000 >= DAYS_TO_KNOW_CLIENTS;
};

// The last weeks, from the first one with orders. While there are few, each one says the Monday it begins on.
function getWeeks(weeks) {
  const first = weeks.findIndex(({ orders }) => orders > 0);
  if (first < 0) return [];
  const shown = weeks.slice(first);
  return shown.map(({ week, orders }, position) => ({
    key: week,
    value: orders,
    label: shown.length <= NAMED_WEEKS ? `${Number(week.slice(8))} ${getMonthLabel(week).toLowerCase()}` : undefined,
    isNow: position === shown.length - 1,
  }));
}

/** Everything Inicio shows of the month that is chosen. */
export function presentBusiness(summary) {
  const index = Math.max(0, summary.months.findIndex((item) => item.month === summary.month));
  const month = summary.months[index];
  // A month that started halfway cannot be compared.
  const previous = summary.months[index - 1] || null;
  const before = previous && summary.since && summary.since <= previous.month ? previous : null;
  const isNow = index === summary.months.length - 1;
  const owed = summary.ages.reduce((total, age) => ({ amount: total.amount + age.amount, count: total.count + age.invoices }), { amount: 0, count: 0 });
  const old = summary.ages.filter((age) => age.from > 60).reduce((total, age) => ({ amount: total.amount + age.amount, count: total.count + age.invoices }), { amount: 0, count: 0 });
  const next = summary.months.at(-1).month;
  return {
    month: month.month,
    name: getMonthName(month.month),
    title: getMonthTitle(month.month),
    isNow,
    // Without any invoice there is no money to show yet.
    hasMoney: Boolean(summary.since),
    canGoBack: index > 0,
    hero: getHero({ month, before, isNow, summary }),
    figures: getFigures({ month, before, isNow, owed: { ...owed, credits: summary.credits } }),
    columns: summary.months.map((item) => ({ key: item.month, label: getMonthLabel(item.month), name: getMonthTitle(item.month), values: [item.billed, item.collected] })),
    coming: Array.from({ length: SHOWN_MONTHS - summary.months.length }, (_, offset) => getMonthLabel(addMonths(next, offset + 1))),
    ages: getAges(summary.ages),
    daysToCollect: summary.days_to_collect,
    old: old.count ? { ...old, oldest: summary.oldest } : null,
    sources: getSources(summary, { billed: month.billed, sales: month.sales, before }),
    buyers: { total: month.clients, fresh: month.new_clients, back: month.clients - month.new_clients, isKnown: isKnown(summary, month.month) },
    gone: summary.gone,
    weeks: getWeeks(summary.weeks),
  };
}

/** What can be chosen as a goal: from the last month that was complete. */
export function getGoalOptions(summary) {
  const last = summary.months.at(-2);
  if (!last || !summary.since || summary.since > last.month || !(last.billed > 0)) return [];
  const round = (value) => Math.ceil(value / 5000) * 5000;
  return [
    { label: `Igual que ${getMonthName(last.month)}`, value: round(last.billed) },
    { label: "10% más", value: round(last.billed * 1.1) },
    { label: "20% más", value: round(last.billed * 1.2) },
  ];
}
