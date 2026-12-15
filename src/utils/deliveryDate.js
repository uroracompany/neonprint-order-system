import { BUSINESS_TIME_ZONE } from "./businessTimeZone.js";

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

export const getMinimumDeliveryDate = (now = new Date()) => toBusinessDateKey(now);

export const getDeliveryDateKey = (value) => String(value || "").slice(0, 10);

export const isValidDateKey = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const isDeliveryDateBeforeBusinessDate = (value, businessDateKey) => {
  const deliveryDateKey = getDeliveryDateKey(value);
  if (!isValidDateKey(deliveryDateKey) || !isValidDateKey(businessDateKey)) return false;
  return deliveryDateKey < businessDateKey;
};

export const isDeliveryDateInPast = (value, now = new Date()) => {
  const dateKey = getDeliveryDateKey(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey < getMinimumDeliveryDate(now);
};

export const isPastDeliveryDateChange = (nextValue, previousValue, now = new Date()) => (
  isDeliveryDateInPast(nextValue, now)
  && getDeliveryDateKey(nextValue) !== getDeliveryDateKey(previousValue)
);
