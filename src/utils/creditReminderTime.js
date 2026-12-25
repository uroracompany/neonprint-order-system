// The dates of the credit reminders. They are written and read in the time of the shop, wherever the computer is, and they
// are compared with the clock of the server.
export const CREDIT_REMINDER_TIME_ZONE = "America/Santo_Domingo";

export const getMonotonicNow = () => (
  typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : 0
);

// `clock`: { serverNowMs, clientMonotonicMs }, the time of the server and the moment it was asked.
export const getCreditReminderServerNow = (clock) => (clock ? clock.serverNowMs + (getMonotonicNow() - clock.clientMonotonicMs) : null);

const getTimeZoneDateParts = (date) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CREDIT_REMINDER_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
};

const pad = (value, length = 2) => String(value).padStart(length, "0");
const formatDatetimeLocalParts = ({ year, month, day, hour = 0, minute = 0 }) => `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;

const getTimeZoneOffsetMs = (date) => {
  const { year, month, day, hour, minute, second } = getTimeZoneDateParts(date);
  return Date.UTC(year, month - 1, day, hour, minute, second || 0) - date.getTime();
};

// A moment as the value of a datetime-local field; empty if it is not a moment.
export const toCreditReminderInput = (ms) => (Number.isFinite(ms) ? formatDatetimeLocalParts(getTimeZoneDateParts(new Date(ms))) : "");

// The value of a datetime-local field as a moment; NaN if it is not complete.
export function zonedDatetimeLocalToUtcMs(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || "");
  if (!match) return NaN;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const firstInstant = utcGuess - getTimeZoneOffsetMs(new Date(utcGuess));
  return utcGuess - getTimeZoneOffsetMs(new Date(firstInstant));
}

// Some days from now, at nine in the morning.
export function getDefaultCreditReminderAt(baseTimeMs, days = 1) {
  const { year, month, day } = getTimeZoneDateParts(Number.isFinite(baseTimeMs) ? new Date(baseTimeMs) : new Date());
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return formatDatetimeLocalParts({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: 9 });
}
