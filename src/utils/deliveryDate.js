import { BUSINESS_TIME_ZONE } from "./businessTimeZone.js";
import { getNow } from "./serverTime.js";

const DELIVERY_TIME_ZONE = BUSINESS_TIME_ZONE;

const toBusinessDateKey = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DELIVERY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const dateParts = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
};

export const getMinimumDeliveryDate = (now = getNow()) => toBusinessDateKey(now);

// When the day of today began in the shop, which has no daylight saving time.
export const getStartOfToday = (now = getNow()) => new Date(`${toBusinessDateKey(now)}T00:00:00-04:00`);

export const getDeliveryDateKey = (value) => String(value || "").slice(0, 10);

export const isValidDateKey = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const isDeliveryDateInPast = (value, now = getNow()) => {
  const dateKey = getDeliveryDateKey(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey < getMinimumDeliveryDate(now);
};

export const isPastDeliveryDateChange = (nextValue, previousValue, now = getNow()) => (
  isDeliveryDateInPast(nextValue, now)
  && getDeliveryDateKey(nextValue) !== getDeliveryDateKey(previousValue)
);
