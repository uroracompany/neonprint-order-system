// Productividad of Equipo, ready to be drawn: what each department, person and printer did in a period. The database adds everything up
// (admin_team_productivity says what each part of its answer is); here it is compared and put in words. The components only draw this.
import { DEPARTMENTS, getRole } from "./adminTeamView";
import { countWorkdays, getPeriod, getRange, getStart, movePeriod, toDay, toKey } from "./businessPeriods";
import { compare, compareCount, countOf, FEW, formatPercent, formatShare, getMonthLabel, getMonthTitle, roundThousands } from "./businessSummaryView";
import { formatMoney } from "./money";

const HOURS_OF_A_DAY = 10;
const SHOWN_MONTHS = 6;
const LONG_BACKLOG = 60;
const AREAS = { dtf: "DTF", digital: "Digital", ploteo: "Ploteo" };
const NO_COMPARISON = { change: null, text: "Sin comparación todavía" };
const NOTHING = { value: 0, text: "—" };
const plain = (text) => ({ change: null, text });
const sum = (list, of) => list.reduce((total, item) => total + (of(item) || 0), 0);

/** "40 min", "3.4 h" or "1.5 días", of ten hours of work. */
export function formatWorkTime(hours) {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return minutes < 1 ? "Menos de 1 min" : `${minutes} min`;
  if (hours < HOURS_OF_A_DAY) return `${Number(hours.toFixed(1))} h`;
  const days = Number((hours / HOURS_OF_A_DAY).toFixed(1));
  return `${days} ${days === 1 ? "día" : "días"}`;
}
const formatHours = (hours) => (hours > 0 && hours < 1 ? formatWorkTime(hours) : `${Math.round(hours).toLocaleString("en-US")} h`);

// What is measured of the people of each department: read(tally) is { value, text }. isRate: it is not added up. The first three can
// be drawn. needsMoney: it only exists with invoices.
const count = { key: "done", label: "Órdenes", read: ({ done = 0 }) => ({ value: done, text: done.toLocaleString("en-US") }) };
const money = (key, label, of) => ({ key, label, needsMoney: true, read: (tally) => ({ value: of(tally) || 0, text: formatMoney(Math.round(of(tally) || 0)) }) });
const time = (label) => ({ key: "time", label, isRate: true, read: ({ hours = 0, timed }) => (timed ? { value: hours / timed, text: formatWorkTime(hours / timed) } : NOTHING) });
const share = (key, label) => ({ key, label, isRate: true, read: ({ good = 0, judged }) => (judged ? { value: good / judged, text: formatShare(good, judged) } : NOTHING) });
const MEASURES = {
  sales: [
    money("amount", "Vendido", ({ amount }) => amount),
    count,
    { ...money("average", "Venta promedio", ({ amount, bills }) => amount / (bills || 1)), isRate: true },
    { key: "fresh", label: "Clientes nuevos", read: ({ fresh = 0 }) => ({ value: fresh, text: String(fresh) }) },
    { key: "paid", label: "Ya cobrado", isRate: true, needsMoney: true, read: ({ paid = 0, amount }) => (amount ? { value: paid / amount, text: formatPercent(paid / amount) } : NOTHING) },
  ],
  design: [count, time("Tarda en cada una"), share("good", "Bien a la primera")],
  quote: [count, money("amount", "Cobrado", ({ amount }) => amount), time("Tarda en cada una")],
  production: [{ ...count, label: "Archivos" }, time("Tarda en cada uno"), share("good", "Bien a la primera")],
  delivery: [count, share("good", "A tiempo"), time("Espera en Entrega")],
};
// The numbers that are added up; from them comes everything else.
const FIELDS = ["done", "hours", "timed", "judged", "good", "amount", "paid", "bills", "fresh"];
const addUp = (people, key) => Object.fromEntries(FIELDS.map((field) => [field, sum(people, (person) => person[key][field])]));

// How long what waits takes, at the pace of the last two months. Empty when nothing waits or too few were finished to know the pace.
function getBacklog(waiting, done, workdays) {
  if (!waiting || done < FEW || !workdays) return "";
  const days = Math.round(waiting / (done / workdays));
  if (days > LONG_BACKLOG) return `Más de ${LONG_BACKLOG} días de trabajo`;
  return days < 1 ? "Menos de un día de trabajo" : `${countOf(days, "día")} de trabajo`;
}

// What says the most of a person or a department: what Ventas sold, once there are invoices, and how much the others finished.
function getMain({ key, unit }, now, before, { hasMoney, note, moneyNote }, formatSold) {
  const { done = 0, amount = 0 } = now;
  const text = done ? countOf(done, ...unit) : "";
  if (key !== "sales" || !hasMoney) return { value: done, text, move: note(done, before.done || 0) };
  return { value: amount, text: amount ? formatSold(amount) : text, move: moneyNote(amount, before.amount || 0, { of: before.bills || 0 }) };
}

// The facts of the card of a department: [label, measure], or without a measure how much each person did. Then goes what waits.
const PACE = [["Tardan", "time"], ["Bien hechos", "good"]];
const FACTS = {
  sales: [["Vendido", "amount"], ["Ya cobrado", "paid"]],
  design: PACE,
  quote: [["Tardan", "time"], ["Por persona"]],
  production: PACE,
  delivery: [["Esperan", "time"], ["A tiempo", "good"]],
};
const FACTS_WITHOUT_MONEY = { ...FACTS, sales: [["Clientes nuevos", "fresh"], ["Por persona"]] };

function getFigures({ key, now, before, waiting, backlog: pace }, { note, moneyNote, tail, hasBefore, hasMoney, stopped, late }) {
  const backlog = pace || (waiting ? "Se están trabajando" : "Nada espera");
  const read = (name) => MEASURES[key].find((measure) => measure.key === name).read;
  const figure = (icon, label, value, text) => ({ key: label, icon, label, value, note: typeof text === "string" ? plain(text) : text });
  const timeNote = hasBefore && before.timed ? `Antes, ${read("time")(before).text}` : "En horas de trabajo";
  const done = now.done.toLocaleString("en-US");
  const moved = note(now.done, before.done, { tail }) || NO_COMPARISON;
  if (key === "sales") {
    const fresh = figure("people", "Clientes nuevos", String(now.fresh), "Compraron por primera vez");
    if (!hasMoney) return [figure("orders", "Órdenes", done, moved), fresh, figure("alert", "Esperan en Ventas", String(waiting), backlog)];
    return [
      figure("cash", "Vendido", read("amount")(now).text, moneyNote(now.amount, before.amount, { of: before.bills, tail }) || NO_COMPARISON),
      figure("receipt", "Venta promedio", read("average")(now).text, `De ${countOf(now.bills, "factura")}`),
      fresh,
      figure("check", "Ya cobrado", read("paid")(now).text, "De lo que vendieron"),
    ];
  }
  const again = now.judged - now.good;
  if (key === "design") {
    return [
      figure("orders", "Diseñadas", done, moved),
      figure("clock", "Tardan en cada una", read("time")(now).text, timeNote),
      figure("check", "Bien a la primera", read("good")(now).text, now.judged ? (again ? `Producción devolvió ${countOf(again, "orden", "órdenes")}` : "Producción no devolvió ninguna") : "Se cuenta desde el 27 de diciembre"),
      figure("alert", "Esperan ahora", String(waiting), backlog),
    ];
  }
  if (key === "quote") {
    return [
      figure("orders", "Autorizadas", done, moved),
      ...(hasMoney ? [figure("cash", "Cobrado", read("amount")(now).text, "Lo que recibieron")] : []),
      figure("clock", "Tardan en cada una", read("time")(now).text, timeNote),
      figure("alert", "Esperan ahora", String(waiting), backlog),
    ];
  }
  if (key === "production") {
    return [
      figure("file", "Archivos terminados", done, moved),
      figure("clock", "Tardan en cada uno", read("time")(now).text, timeNote),
      figure("check", "Bien a la primera", read("good")(now).text, again ? `${countOf(again, "archivo")} ${again === 1 ? "se repitió" : "se repitieron"}` : "Ninguno se repitió"),
      stopped ? figure("pause", "Máquinas paradas", formatHours(stopped.hours), `Sobre todo ${stopped.name}`) : figure("alert", "Esperan ahora", String(waiting), backlog),
    ];
  }
  return [
    figure("box", "Entregadas", done, moved),
    figure("check", "A tiempo", read("good")(now).text, "De las que tenían fecha"),
    figure("clock", "Esperan en Entrega", read("time")(now).text, "Hasta que las recogen"),
    figure("alert", "Por entregar ahora", String(waiting), late ? countOf(late, "atrasada") : "Ninguna atrasada"),
  ];
}

function getPrinters({ printers, loose }, { note, hasMoney }) {
  const rows = printers.map(({ id, name, now, before }) => ({ key: id, name, ...now, move: note(now.files, before.files) }));
  const withPrinters = new Set(printers.map(({ area }) => area));
  return {
    rows,
    hasWork: rows.some(({ files }) => files > 0),
    measures: [
      { key: "files", label: "Archivos", format: (value) => countOf(value, "archivo"), says: "La que más imprime" },
      ...(hasMoney ? [{ key: "sold", label: "Genera", format: (value) => roundThousands(value), says: "La que más dinero genera" }] : []),
      ...(rows.some(({ hours }) => hours > 0) ? [{ key: "hours", label: "Horas", format: formatHours, says: "La que más trabaja" }] : []),
    ],
    // What an area without printers did, and what was printed without saying where.
    apart: loose.filter(({ area }) => !withPrinters.has(area)).map(({ area, files, sold }) => ({ name: AREAS[area] || area, files: countOf(files, "archivo"), sold: hasMoney && sold > 0 ? roundThousands(sold) : "" })),
    unknown: sum(loose.filter(({ area }) => withPrinters.has(area)), ({ files }) => files),
    stops: rows.filter(({ stopped }) => stopped > 0).sort((one, other) => other.stopped - one.stopped)
      .map(({ key, name, stopped, reason }) => ({ key, name, value: stopped, text: formatHours(stopped), note: reason })),
  };
}

/** Everything Productividad shows of a period. `data`: admin_team_productivity of that period. `kind`, `step`: getRange. */
export function presentProductivity(data, { kind, step }) {
  const now = toDay(data.now);
  const since = data.since ? toDay(data.since) : Math.floor(now);
  const billedSince = data.billed_since ? toDay(data.billed_since) : null;
  const period = getRange(kind, step, now);
  // A period that was not recorded from its start cannot be compared.
  const range = { ...period, hasBefore: period.beforeFrom >= since - 6, canGoBack: period.from > since };
  const before = getPeriod(kind).before;
  const hasMoney = billedSince !== null && period.end > billedSince;
  const canCompareMoney = range.hasBefore && period.beforeFrom >= billedSince - 6;
  const tail = `que ${before}`;
  const context = {
    tail,
    hasMoney,
    hasBefore: range.hasBefore,
    late: data.late,
    note: (value, last, options) => (range.hasBefore ? compareCount(value, last, options) : null),
    moneyNote: (value, last, options) => (canCompareMoney ? compare(value, last, options) : null),
  };
  const lastMonth = getStart("month", range.end - 0.01);
  const months = Array.from({ length: SHOWN_MONTHS }, (_, index) => movePeriod("month", lastMonth, index + 1 - SHOWN_MONTHS)).filter((month) => movePeriod("month", month, 1) > since);
  const getMonths = (rows) => months.map((day) => {
    const month = toKey(day);
    const value = sum(rows.filter((row) => row[2] === month), (row) => row[3]);
    return { key: month, label: getMonthLabel(month), name: getMonthTitle(month), value, text: value.toLocaleString("en-US"), isNow: movePeriod("month", day, 1) > now };
  });
  const printers = getPrinters(data, context);
  const [mostStopped] = printers.stops;
  const stopped = mostStopped ? { hours: sum(printers.stops, ({ value }) => value), name: mostStopped.name } : null;
  const paceFrom = movePeriod("month", lastMonth, -1);
  const workdays = countWorkdays(Math.max(paceFrom, since), range.end);

  const departments = DEPARTMENTS.filter(({ unit }) => unit).map(({ key, name, stage, unit }) => {
    const rows = data.months.filter(([department]) => department === key);
    const measures = MEASURES[key].filter(({ needsMoney }) => hasMoney || !needsMoney);
    const people = data.people.filter(({ department }) => department === key).map((person) => {
      const role = getRole(person.role);
      return {
        ...person,
        key: person.id,
        name: person.name || "Sin nombre",
        // Somebody of another department says which one.
        area: role.department === key ? role.area || "" : role.label,
        values: Object.fromEntries(measures.map((measure) => [measure.key, measure.read(person.now)])),
        main: getMain({ key, unit }, person.now, person.before, context, (amount) => formatMoney(Math.round(amount))),
        move: context.note(person.now.done || 0, person.before.done || 0),
        months: getMonths(rows.filter(([, id]) => id === person.id)),
      };
    }).sort((one, other) => (other.now.done || 0) - (one.now.done || 0) || one.name.localeCompare(other.name, "es"));
    const all = addUp(people, "now");
    const last = addUp(people, "before");
    const waiting = data.waiting[key] || 0;
    const recent = sum(rows.filter((row) => row[2] >= toKey(paceFrom)), (row) => row[3]);
    const active = people.filter((person) => person.now.done > 0);
    const [best] = active;
    const department = { key, name, stage, unit, people, measures, now: all, before: last, waiting, backlog: getBacklog(waiting, recent, workdays) };
    const perPerson = active.length ? Number((all.done / active.length).toFixed(1)).toLocaleString("en-US") : "—";
    return {
      ...department,
      main: getMain(department, all, last, context, roundThousands),
      move: context.note(all.done, last.done),
      facts: [
        ...(hasMoney ? FACTS : FACTS_WITHOUT_MONEY)[key].map(([label, by]) => ({ label, value: by ? measures.find((measure) => measure.key === by).read(all).text : perPerson })),
        { label: "Le esperan", value: String(waiting) },
      ],
      figures: getFigures(department, { ...context, stopped }),
      months: getMonths(rows),
      best: best && { name: best.name, says: all.done < FEW ? `${best.now.done} de ${countOf(all.done, ...unit)}` : `el ${formatPercent(best.now.done / all.done)} del total`, isAlone: active.length === 1 },
      // Who had more work sent back than one, when there is somebody to compare with.
      again: ["design", "production"].includes(key) && active.length > 1
        ? active.map((person) => ({ name: person.name, count: (person.now.judged || 0) - (person.now.good || 0), of: person.now.judged || 0 })).filter((person) => person.count > 1).sort((one, other) => other.count / other.of - one.count / one.of)[0] || null
        : null,
      // What each one does on average, to put a person beside it.
      average: Object.fromEntries(measures.map((measure) => {
        const total = measure.isRate || !active.length ? all : Object.fromEntries(FIELDS.map((field) => [field, all[field] / active.length]));
        return [measure.key, measure.key === "done" && active.length ? perPerson : measure.read(measure.key === "fresh" ? { fresh: Number(total.fresh.toFixed(1)) } : total).text];
      })),
    };
  });

  return { range, before, departments, printers };
}
