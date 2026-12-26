// What time it is, whatever the clock of this computer says: the time of the server, once it is known (serverTimeService).
// Everything that decides with "now" or "today" uses it. In server/ nothing sets it, so there it is the clock of the machine.
import { BUSINESS_TIME_ZONE } from "./businessTimeZone.js";
import { getCreditReminderServerNow, getMonotonicNow } from "./creditReminderTime.js";

let clock = null;

export const setServerTime = (serverNowMs) => {
  clock = Number.isFinite(serverNowMs) ? { serverNowMs, clientMonotonicMs: getMonotonicNow() } : null;
};

// In milliseconds; null while it is not known.
export const getServerNow = () => getCreditReminderServerNow(clock);

export const getNow = () => new Date(getServerNow() ?? Date.now());

// The date of today in the shop, as the headers of the pages show it.
export const formatToday = (options = {}) => getNow().toLocaleDateString("es-DO", {
  timeZone: BUSINESS_TIME_ZONE, weekday: "long", month: "long", day: "numeric", ...options,
});
