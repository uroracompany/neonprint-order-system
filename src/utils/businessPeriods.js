// The weeks, months, quarters and years of Analítica. A moment is a number of days since 1970 in the calendar of the shop, so that
// the hour of the computer never counts: 20450 is a whole day and 20450.5 its noon.
import { getMonthLabel, getMonthName, getMonthTitle } from "./businessSummaryView";
import { BUSINESS_TIME_ZONE } from "./businessTimeZone";

const DAY = 86_400_000;
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS_IN = { month: 1, quarter: 3, year: 12 };
export const PERIODS = [
  { value: "week", label: "Semana", the: "la semana", now: "Esta semana", last: "Semana anterior", before: "la semana anterior" },
  { value: "month", label: "Mes", the: "el mes", now: "Este mes", last: "Mes anterior", before: "el mes anterior" },
  { value: "quarter", label: "Trimestre", the: "el trimestre", now: "Este trimestre", last: "Trimestre anterior", before: "el trimestre anterior" },
  { value: "year", label: "Año", the: "el año", now: "Este año", last: "Año anterior", before: "el año anterior" },
];
export const getPeriod = (kind) => PERIODS.find((period) => period.value === kind);

const dateOf = (day) => new Date(Math.floor(day) * DAY);
/** From "2026-12-26" or "2026-12-26T14:48:27". */
export const toDay = (text) => Date.parse(text.length > 10 ? `${text}Z` : `${text}T00:00:00Z`) / DAY;
/** "2026-12-26". */
export const toKey = (day) => dateOf(day).toISOString().slice(0, 10);
/** What a clock says in the shop. */
export const toShopDay = (date) => toDay(date.toLocaleString("sv-SE", { timeZone: BUSINESS_TIME_ZONE }).replace(" ", "T"));

// On Sunday the shop is closed. Holidays are not known.
export const isWorkday = (day) => dateOf(day).getUTCDay() !== 0;
export const countWorkdays = (from, to) => {
  let count = 0;
  for (let day = Math.floor(from); day < to; day += 1) count += isWorkday(day) ? 1 : 0;
  return count;
};
export const getWeekdayName = (day) => WEEKDAYS[dateOf(day).getUTCDay()];
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** "26 dic". */
export const formatDay = (day) => `${dateOf(day).getUTCDate()} ${getMonthName(toKey(day)).slice(0, 3)}`;
/** "26 de diciembre". */
export const formatLongDay = (day) => `${dateOf(day).getUTCDate()} de ${getMonthName(toKey(day))}`;

/** When the week, month, quarter or year of a day starts. */
export function getStart(kind, day) {
  const date = dateOf(day);
  if (kind === "week") return Math.floor(day) - ((date.getUTCDay() + 6) % 7);
  const month = date.getUTCMonth();
  return Date.UTC(date.getUTCFullYear(), month - (month % MONTHS_IN[kind]), 1) / DAY;
}

/** The start of the one that is `count` later. */
export function movePeriod(kind, start, count) {
  if (kind === "week") return start + 7 * count;
  const date = dateOf(start);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count * MONTHS_IN[kind], 1) / DAY;
}

/** "7 dic al 13 dic". It says the Sunday too, because what comes in on it counts. */
export const getWeekTitle = (start) => `${formatDay(start)} al ${formatDay(start + 6)}`;

function getTitle(kind, start) {
  if (kind === "week") return getWeekTitle(start);
  if (kind === "month") return getMonthTitle(toKey(start));
  const date = dateOf(start);
  return kind === "quarter" ? `Trimestre ${date.getUTCMonth() / 3 + 1}, ${date.getUTCFullYear()}` : String(date.getUTCFullYear());
}

/** The period that is seen and the one before. `step`: 0 is the one of now, -1 the one before. The one before is cut at the same point. */
export function getRange(kind, step, now) {
  const from = movePeriod(kind, getStart(kind, now), step);
  const to = movePeriod(kind, from, 1);
  const beforeFrom = movePeriod(kind, from, -1);
  const isNow = to > now;
  return { kind, from, to, end: Math.min(to, now), isNow, beforeFrom, beforeEnd: isNow ? Math.min(from, beforeFrom + (now - from)) : from, title: getTitle(kind, from) };
}

/** The columns of a period: its workdays, the weeks of a quarter or the months of a year. isUsed(day): if something came in on a Sunday. */
export function getColumns({ kind, from, to }, isUsed = () => false) {
  const unit = { quarter: "week", year: "month" }[kind] || "day";
  const columns = [];
  for (let start = from, next; start < to; start = next) {
    next = unit === "day" ? start + 1 : Math.min(to, movePeriod(unit, getStart(unit, start), 1));
    if (unit === "day" && !isWorkday(start) && !isUsed(start)) continue;
    const weekday = capitalize(getWeekdayName(start));
    columns.push({
      from: start,
      to: next,
      label: unit === "month" ? getMonthLabel(toKey(start)) : kind === "week" ? weekday.slice(0, 3) : String(dateOf(start).getUTCDate()),
      name: unit === "month" ? getMonthTitle(toKey(start)) : unit === "week" ? `${formatDay(start)} al ${formatDay(next - 1)}` : `${weekday} ${formatLongDay(start)}`,
    });
  }
  return { unit, columns };
}

/** "7 a. m." from 7, always in one line. */
export const formatHour = (hour) => `${((hour + 11) % 12) + 1}\u00a0${hour < 12 ? "a.\u00a0m." : "p.\u00a0m."}`;

/** "12 min", "5 h" or "1.4 días". */
export function formatTime(days) {
  if (days === null) return "Sin datos";
  const minutes = Math.round(days * 1440);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  return days < 1 ? `${Math.max(1, Math.round(days * 24))} h` : `${Number(days.toFixed(1))} ${days.toFixed(1) === "1.0" ? "día" : "días"}`;
}
/** What is said of a period in a sentence: "este mes", "en noviembre 2026" or "del 7 dic al 13 dic". */
export const sayPeriod = ({ kind, isNow, title }) => (isNow ? getPeriod(kind).now.toLowerCase() : `${{ week: "del", quarter: "en el" }[kind] || "en"} ${title.toLowerCase()}`);
