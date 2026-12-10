const DELIVERY_TIME_ZONE = "America/Asuncion";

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

export const isDeliveryDateInPast = (value, now = new Date()) => {
  const dateKey = getDeliveryDateKey(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey < getMinimumDeliveryDate(now);
};

export const isPastDeliveryDateChange = (nextValue, previousValue, now = new Date()) => (
  isDeliveryDateInPast(nextValue, now)
  && getDeliveryDateKey(nextValue) !== getDeliveryDateKey(previousValue)
);
