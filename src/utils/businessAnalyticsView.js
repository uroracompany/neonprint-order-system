// The numbers of Analítica, ready to be drawn. The database adds everything up (admin_business_analytics says what each part of its
// answer is); here they are cut by period, compared and put in words. The components only draw this.
import { countWorkdays, formatDay, formatHour, formatLongDay, getColumns, getPeriod, getRange, getStart, getWeekdayName, movePeriod, PERIODS, toDay, toKey } from "./businessPeriods";
import { getFindings, getHealth } from "./businessAnalyticsWords";
import { compare, compareCount, DAYS_TO_KNOW_CLIENTS, FEW, formatPercent, formatShare, getClosing, getMonthLabel, getMonthName, getMonthTitle, roundThousands } from "./businessSummaryView";
import { formatMoney } from "./money";
import { getMethodLabel } from "./invoiceView";
import { forecastSales } from "./salesForecast";

// With fewer days than these there is not enough to tell.
export const NEEDS = { onTime: 14, average: 14, collect: 30, leadWeeks: 42, clients: DAYS_TO_KNOW_CLIENTS, usual: 120, cohorts: 120, forecast: 180, year: 300 };
/** And how many orders, or files of a printer, for what is measured week by week. */
export const ORDERS_NEEDED = 30;
// An hour is the strongest one when orders came in it at least this many times.
const ORDERS_OF_A_PEAK = 5;
const FULL_MONTHS_TO_FORECAST = 6;
const WORKDAYS_OF_A_MONTH = 26;
const WORKDAYS_IN = { day: 1, week: 6, month: WORKDAYS_OF_A_MONTH };
// A stage that takes a few hours more than always is not a problem.
const STUCK_AFTER_DAYS = 0.15;
const AREAS = { dtf: "DTF", digital: "Digital", ploteo: "Ploteo" };
const STAGES = {
  Pending: { name: "Pendientes", stage: "sales" },
  in_Design: { name: "Diseño", stage: "design" },
  in_Quote: { name: "Control de caja", stage: "quote" },
  in_Production: { name: "Producción", stage: "production" },
  in_Termination: { name: "Terminación", stage: "production" },
  in_Completed: { name: "Entrega", stage: "delivery" },
};
const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const GROUPS = [
  ["often", "Frecuentes", "3 pedidos o más y vinieron hace poco"],
  ["sometimes", "De vez en cuando", "Pocos pedidos en el año"],
  ["fresh", "Nuevos", "Su primer pedido fue hace menos de 45 días"],
  ["leaving", "Se están perdiendo", "Pedían seguido y llevan más de 45 días sin volver"],
];
const NO_COMPARISON = { change: null, text: "Sin comparación todavía" };

const sum = (list, of = (item) => item) => list.reduce((total, item) => total + of(item), 0);
const mean = (list) => (list.length ? sum(list) / list.length : 0);
const best = (list) => mean([...list].sort((one, other) => other - one).slice(0, 3)) || 1;
const toWeeks = (weeks, count) => Array.from({ length: count }, (_, index) => weeks[index] || 0);

/** How much there was between two moments: read.orders(from, to), and the same with invoices, billed and collected. */
function makeReader(days, sameHour, now) {
  const today = Math.floor(now);
  const first = days.length ? toDay(days[0][0]) : today;
  const fields = ["orders", "invoices", "billed", "collected"];
  const partOf = Object.fromEntries(sameHour.map(([key, ...values]) => [toDay(key), values]));
  return Object.fromEntries(fields.map((field, position) => {
    // until[n]: everything before the day n.
    const until = new Float64Array(today - first + 2);
    days.forEach(([key, ...values]) => { until[toDay(key) - first + 1] = values[position]; });
    for (let index = 1; index < until.length; index += 1) until[index] += until[index - 1];
    const before = (moment) => {
      const day = Math.floor(moment);
      if (day < first) return 0;
      if (day > today || moment === now) return until.at(-1);
      return until[day - first] + (moment > day ? partOf[day]?.[position] || 0 : 0);
    };
    return [field, (from, to) => (to > from ? before(to) - before(from) : 0)];
  }));
}

function getMoney({ data, read, range, billedSince }) {
  const { from, end, isNow, kind } = range;
  if (billedSince === null || end <= billedSince) return null;
  const billed = read.billed(from, end);
  const collected = read.collected(from, end);
  const owedAt = (moment) => read.billed(billedSince - 1, moment) - read.collected(0, moment);
  const owed = owedAt(end);
  const lastDays = Math.min(90, end - billedSince);
  const recent = read.billed(end - lastDays, end);
  const money = {
    billed,
    collected,
    owed,
    openingOwed: owedAt(from),
    daysToCollect: lastDays >= NEEDS.collect && recent > 0 ? Math.round((owed * lastDays) / recent) : null,
    workdays: countWorkdays(Math.max(from, billedSince), end),
    costs: null,
  };
  if (!data.costs.length) return money;

  // The costs of a month are the last ones written until then; before the first time, those.
  const costsOf = (day) => data.costs.findLast(({ month }) => month <= toKey(day)) || data.costs[0];
  const fixedOf = ({ payroll, rent, power, other }) => payroll + rent + power + other;
  const last = costsOf(end - 0.01);
  const ofAWeek = (fixedOf(last) * 12) / 52;
  // The days before the first invoice did not sell anything here, so they do not have to pay the costs either.
  const partSince = (start, next) => (billedSince <= start ? 1 : countWorkdays(billedSince, next) / countWorkdays(start, next));
  let fixed = 0;
  let materials = 0;
  if (kind === "week") {
    fixed = ofAWeek * partSince(from, range.to);
    materials = billed * last.materials_share;
  } else {
    for (let month = getStart("month", Math.max(from, billedSince)); month < end; month = movePeriod("month", month, 1)) {
      const costs = costsOf(month);
      const next = movePeriod("month", month, 1);
      fixed += fixedOf(costs) * partSince(month, next);
      materials += read.billed(month, Math.min(end, next)) * costs.materials_share;
    }
  }
  // In whole pesos, so that what the screen says adds up.
  fixed = Math.round(fixed);
  materials = Math.round(materials);
  const share = billed ? materials / billed : last.materials_share;
  let left = 0;
  let coveredOn = null;
  for (let day = from; day < end && coveredOn === null; day += 1) {
    left += read.billed(day, Math.min(end, day + 1)) * (1 - costsOf(day).materials_share);
    if (left > 0 && left >= fixed) coveredOn = formatLongDay(day);
  }
  // Of what is running, only the part of the costs that its days have to pay.
  const unit = kind === "week" ? "week" : "month";
  const start = getStart(unit, end - 0.01);
  const pending = isNow ? 1 - countWorkdays(start, end) / countWorkdays(start, movePeriod(unit, start, 1)) : 0;
  const fixedUntilNow = fixed - pending * (kind === "week" ? ofAWeek : fixedOf(last));
  const profit = billed - materials - fixed;
  return {
    ...money,
    costs: {
      materials,
      fixed,
      profit,
      coveredOn,
      since: billedSince > from ? formatLongDay(billedSince) : null,
      needed: fixed / (1 - share),
      neededDaily: fixedOf(last) / (1 - last.materials_share) / WORKDAYS_OF_A_MONTH,
      share: billed ? profit / billed : null,
      shareUntilNow: billed ? (billed - materials - fixedUntilNow) / billed : null,
    },
  };
}

// How the period goes, day by day, over the one before.
function getPace(count, range, now, hasBefore) {
  const { kind, from, to, beforeFrom } = range;
  const days = Array.from({ length: Math.max(to - from, from - beforeFrom) }, (_, index) => index);
  const last = days.length - 1;
  const marks = {
    week: days,
    month: [0, 0.25, 0.5, 0.75, 1].map((part) => Math.round(part * last)),
    quarter: [0, 1, 2].map((month) => movePeriod("month", from, month) - from),
    year: [...[0, 3, 6, 9].map((month) => movePeriod("month", from, month) - from), last],
  }[kind];
  const nameOf = (index) => (kind === "week" ? getWeekdayName(from + index) : kind === "month" ? `día ${index + 1}` : formatDay(from + index));
  const labelOf = (index) => (kind === "week" ? nameOf(index).slice(0, 3) : kind === "month" ? String(index + 1) : getMonthName(toKey(from + index)).slice(0, 3));
  const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  return {
    labels: days.map((index) => upper(nameOf(index))),
    ticks: marks.map((at) => ({ at, label: upper(labelOf(at)) })),
    now: days.map((index) => (from + index < to && from + index <= now ? count(from, Math.min(range.end, from + index + 1)) : null)),
    before: hasBefore ? days.map((index) => (beforeFrom + index < from ? count(beforeFrom, beforeFrom + index + 1) : null)) : null,
  };
}

// "+20%", or "+4" from only a few. of, format: for money, how many invoices it comes from and how it is written.
function getMove(value, before, { of = before, format = String } = {}) {
  if (of >= FEW) {
    const { change } = compare(value, before);
    return { change, text: change ? `${change > 0 ? "+" : "−"}${Math.abs(change)}%` : "Igual" };
  }
  const change = value - before;
  return { change, text: change ? `${change > 0 ? "+" : "−"}${format(Math.abs(change))}` : "Igual" };
}

// How much it grows: today, and each period until now.
function getGrowth({ read, now, since, billedSince }) {
  const today = Math.floor(now);
  const rows = [
    { key: "day", name: "Hoy", tail: `contra el ${getWeekdayName(today)} pasado`, from: today, before: today - 7 },
    ...PERIODS.map(({ value, now: name, before }) => {
      const from = getStart(value, now);
      return { key: value, name, tail: `contra ${before}`, from, before: movePeriod(value, from, -1) };
    }),
  ];
  return rows.map(({ key, name, tail, from, before }) => {
    const beforeEnd = Math.min(from, before + (now - from));
    const billed = read.billed(from, now);
    const billedBefore = read.billed(before, beforeEnd);
    return {
      key,
      name,
      tail,
      orders: read.orders(from, now),
      ordersMove: before < since - 6 ? null : getMove(read.orders(from, now), read.orders(before, beforeEnd)),
      billed,
      billedMove: billedSince === null || before < billedSince - 6 || !billedBefore ? null : getMove(billed, billedBefore, { of: read.invoices(before, beforeEnd), format: roundThousands }),
    };
  });
}

function getStages(rows, known) {
  const stages = rows.map(({ stage, time, usual, waiting }) => {
    const normal = known >= NEEDS.usual ? usual : null;
    return { key: stage, ...STAGES[stage], time, usual: normal, waiting, extra: normal && time ? time - normal : 0 };
  }).filter(({ time, waiting }) => time !== null || waiting > 0);
  if (!stages.length) return { stages, longest: null, stuck: null };
  const slowest = stages.reduce((worst, stage) => (stage.extra > worst.extra ? stage : worst));
  return { stages, longest: stages.reduce((worst, stage) => (stage.time > worst.time ? stage : worst)), stuck: slowest.extra > STUCK_AFTER_DAYS ? slowest : null };
}

// The orders of each day and hour. The shop works from 8 to 6; another hour, or Sunday, only appears when orders do come in it.
function getBusyHours(busy) {
  const enough = sum(busy, ([, , orders]) => orders) * 0.01;
  const used = busy.filter(([, , orders]) => orders > enough);
  const hours = used.map(([, hour]) => hour);
  const first = Math.min(8, ...hours);
  const last = Math.max(17, ...hours);
  const days = used.some(([day]) => day === 7) ? 7 : 6;
  const rows = Array.from({ length: days }, (_, day) => ({ name: WEEKDAYS[day], values: Array(last - first + 1).fill(0) }));
  busy.forEach(([day, hour, orders]) => { if (day <= days && hour >= first && hour <= last) rows[day - 1].values[hour - first] = orders; });
  const peak = rows.flatMap((row) => row.values.map((orders, index) => ({ orders, day: row.name.toLowerCase(), index }))).reduce((most, item) => (item.orders > most.orders ? item : most));
  const columns = Array.from({ length: last - first + 1 }, (_, index) => {
    const hour = first + index;
    const name = formatHour(hour);
    // 6 am, 12 pm and 6 pm say which half of the day it is, and also the first one unless it is beside one of them.
    const isKey = hour % 6 === 0 || (index === 0 && hour % 6 < 4);
    return { name, isKey, label: isKey ? name.replace(/\.\s?/g, "") : name.split("\u00a0")[0] };
  });
  return { rows, hours: columns, peak: peak.orders >= ORDERS_OF_A_PEAK ? { day: peak.day, hour: columns[peak.index].name } : null };
}

function getWork({ data, known, note, range }) {
  const { now, before } = data.work;
  // Of only a few, how many of them: "2 de 3". It is not a percent to judge or to compare.
  const onTime = now.dated < FEW ? null : now.on_time / now.dated;
  const returned = Number(((now.repeated / now.finished) * 100).toFixed(1));
  return {
    lead: now.lead,
    leadNote: note(now.lead, before.lead, { of: before.delivered }),
    onTime,
    onTimeText: now.dated ? formatShare(now.on_time, now.dated) : "Sin datos",
    onTimeNote: onTime === null ? { change: null, text: now.dated ? "De las que tenían fecha" : NO_COMPARISON.text } : note(onTime, before.on_time / (before.dated || 1), { points: true, of: before.dated }),
    open: data.open,
    late: data.late,
    returned: !now.finished ? "Sin datos" : now.finished < FEW ? formatShare(now.repeated, now.finished) : `${returned}%`,
    ...getStages(data.stages, known),
    leadWeeks: data.lead_weeks.filter(({ week }) => toDay(week) >= range.end - known).map(({ week, half, most }) => ({ key: week, label: formatDay(toDay(week)), half, most })),
    busy: getBusyHours(data.busy),
  };
}

function getClients({ data, known, note, range, invoices }) {
  const { buyers, year } = data;
  // While most of the orders have no invoice, the money is only of some clients: what they order is what tells.
  const isByAmount = year.amount > 0 && invoices >= year.orders / 2;
  const shareOf = (item) => (isByAmount ? item.amount / year.amount : item.orders / (year.orders || 1));
  return {
    total: buyers.now.total,
    totalNote: note(buyers.now.total, buyers.before.total),
    fresh: buyers.now.fresh,
    // At first everybody is new here, although they have been buying for years.
    freshNote: known < NEEDS.clients ? { change: null, text: "Su primer pedido en el sistema" } : note(buyers.now.fresh, buyers.before.fresh),
    back: buyers.now.total - buyers.now.fresh,
    months: data.client_months.filter(({ month }) => movePeriod("month", toDay(month), 1) > range.end - known)
      .map(({ month, total, fresh }) => ({ key: month, label: getMonthLabel(month), name: getMonthTitle(month), fresh, back: total - fresh })),
    isByAmount,
    // The database puts first the ones with more money, so in between there is no list of the biggest ones.
    top: isByAmount || !year.amount ? year.top.map((client) => ({ ...client, share: shareOf(client) })) : [],
    // Some invoices, but of less than half of the orders.
    isMixed: !isByAmount && year.amount > 0,
    first3: shareOf(year.first_3),
    first10: shareOf(year.first_10),
    groups: GROUPS.map(([key, name, hint]) => {
      const group = data.groups.find((item) => item.key === key) || { clients: 0, amount: 0, orders: 0 };
      return { ...group, key, name, hint, share: shareOf(group) };
    }),
    cohorts: data.cohorts.filter(({ month }) => toDay(month) >= range.end - known - 6)
      .map(({ month, clients, ...back }) => ({ key: month, name: getMonthTitle(month), clients, back: [back.back_30, back.back_60, back.back_90].map((count) => (count === null ? null : count / (clients || 1))) })),
    value: year.clients ? year.amount / year.clients : 0,
    orders: year.clients ? year.orders / year.clients : 0,
  };
}

// When an area reaches its best weeks, if its work keeps growing like in the last year.
function getRooms(areas, now) {
  return areas.map(({ area, weeks }) => {
    const list = toWeeks(weeks, 52);
    const top = best(list);
    const use = Math.min(1, mean(list.slice(0, 8)) / top);
    const growth = Math.max(0.002, (mean(list.slice(0, 26)) / (mean(list.slice(26)) || 1)) ** (1 / 6) - 1);
    const months = Math.max(0, Math.log(0.97 / use) / Math.log(1 + growth));
    const when = months < 1 ? "Ya está al tope" : months > 18 ? "Aguanta más de un año" : `Se llena en ${getMonthName(toKey(movePeriod("month", getStart("month", now), Math.round(months))))}`;
    return { key: area, name: AREAS[area] || area, use, weekly: Math.round(mean(list.slice(0, 8))), best: Math.round(top), months, when };
  }).sort((one, other) => one.months - other.months);
}

function getProjection({ data, read, now, billedSince }) {
  const thisMonth = getStart("month", now);
  const recent = Math.max(1, Math.min(90, now - (billedSince ?? now)));
  const invoices = read.invoices(now - recent, now);
  // A few invoices, or those of a few days, are not what the shop sells in a month.
  const base = {
    orders: Math.max(1, Math.round((invoices * 30) / recent)),
    average: invoices >= FEW && recent >= NEEDS.average ? Math.max(50, Math.round(read.billed(now - recent, now) / invoices / 50) * 50) : 0,
  };
  const projection = { base, rooms: getRooms(data.areas, now), months: [], ahead: [], hasForecast: false, soFar: 0, closing: null };
  if (billedSince === null) return projection;

  const billedInMonth = (month) => read.billed(month, Math.min(now, movePeriod("month", month, 1)));
  const full = [];
  // A month that started some days late is not a full one.
  for (let month = getStart("month", billedSince + 27); month < thisMonth; month = movePeriod("month", month, 1)) full.push({ month: toKey(month), value: billedInMonth(month) });
  const soFar = billedInMonth(thisMonth);
  const hasForecast = full.length >= FULL_MONTHS_TO_FORECAST;
  const [current, ...ahead] = hasForecast ? forecastSales(full, 13) : [];
  const closing = getClosing({ billed: soFar, sales: read.invoices(thisMonth, now), month: toKey(thisMonth) }, { today: toKey(now), since: toKey(billedSince) }) ?? current?.value ?? null;
  const yearStart = getStart("year", now);
  const lastYear = movePeriod("year", yearStart, -1);
  const yearClosing = closing === null ? null : read.billed(yearStart, thisMonth) + closing;
  const quarter = ahead.slice(0, 3);
  return {
    ...projection,
    soFar,
    closing,
    hasForecast,
    months: [...full.slice(-11), { month: toKey(thisMonth), value: closing }],
    ahead: ahead.slice(0, 6),
    yearClosing,
    yearNote: lastYear >= billedSince - 6 ? compare(yearClosing, read.billed(lastYear, yearStart), { tail: "que el año anterior" }) : { change: null, text: "Con lo que falta de este mes" },
    quarter: hasForecast ? { value: sum(quarter, (item) => item.value), low: sum(quarter, (item) => item.low), high: sum(quarter, (item) => item.high) } : null,
    year: hasForecast ? sum(ahead, (item) => item.value) : null,
  };
}

/** Everything Analítica shows of a period. `data`: admin_business_analytics of that period. `kind`, `step`: getRange. */
export function presentAnalytics(data, { kind, step }) {
  const now = toDay(data.now);
  const today = Math.floor(now);
  const since = data.since ? toDay(data.since) : today;
  const billedSince = data.billed_since ? toDay(data.billed_since) : null;
  const read = makeReader(data.days, data.same_hour, now);
  const period = getRange(kind, step, now);
  // A period that was not recorded from its start cannot be compared.
  const range = { ...period, hasBefore: period.beforeFrom >= since - 6, hasMoneyBefore: billedSince !== null && period.beforeFrom >= billedSince - 6, canGoBack: period.from > since };
  const tail = `que ${getPeriod(kind).before}`;
  const noteWhen = (isKnown, make = compare) => (value, before, options) => (isKnown && value !== null ? make(value, before, { tail, ...options }) : NO_COMPARISON);
  const note = noteWhen(range.hasBefore);
  const countNote = noteWhen(range.hasBefore, compareCount);
  const moneyNote = noteWhen(range.hasMoneyBefore);
  const inBoth = (field) => [read[field](range.from, range.end), read[field](range.beforeFrom, range.beforeEnd)];
  const [orders, ordersBefore] = inBoth("orders");
  const [billed, billedBefore] = inBoth("billed");
  const [collected, collectedBefore] = inBoth("collected");
  const [invoices, invoicesBefore] = inBoth("invoices");
  const known = today - since;
  // Each number on its own: five orders and ten pesos given back do not leave a day empty.
  const used = new Set(data.days.filter(([, ...numbers]) => numbers.some((value) => Number(value))).map(([day]) => day));
  const { unit, columns } = getColumns(range, (day) => used.has(toKey(day)));
  const money = getMoney({ data, read, range, billedSince });

  const view = {
    kind,
    range,
    known,
    recorded: read.orders(since, range.end),
    moneyKnown: billedSince === null ? 0 : today - billedSince,
    hasMoney: billedSince !== null,
    orders,
    ordersNote: countNote(orders, ordersBefore),
    columns: columns.map(({ from, to, label, name }) => ({ key: from, label, name, isNow: from <= now && now < to, isComing: from > now, orders: read.orders(from, Math.min(to, now)), collected: read.collected(from, Math.min(to, now)) })),
    unit,
    pace: getPace(billedSince === null ? read.orders : read.billed, range, now, billedSince === null ? range.hasBefore : range.hasMoneyBefore),
    growth: getGrowth({ read, now, since, billedSince }),
    money: money && {
      ...money,
      average: invoices ? billed / invoices : 0,
      averageNote: moneyNote(invoices ? billed / invoices : null, invoicesBefore ? billedBefore / invoicesBefore : 0, { of: invoicesBefore }),
      billedNote: moneyNote(billed, billedBefore, { of: invoicesBefore }),
      collectedNote: moneyNote(collected, collectedBefore, { of: invoicesBefore }),
      limit: money.costs ? money.costs.neededDaily * WORKDAYS_IN[unit] : 0,
      methods: data.methods.map(({ method, amount }) => ({ key: method, name: getMethodLabel(method), value: amount, text: formatMoney(amount), note: formatPercent(amount / (collected || 1)) })).sort((one, other) => other.value - one.value),
    },
    work: getWork({ data, known: range.end - since, note, range }),
    clients: getClients({ data, known: range.end - since, note: countNote, range, invoices: read.invoices(movePeriod("year", range.end, -1), range.end) }),
    projection: getProjection({ data, read, now, billedSince }),
  };
  return { ...view, health: getHealth(view), findings: getFindings(view) };
}
