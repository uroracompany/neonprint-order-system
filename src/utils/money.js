// Amounts in pesos. They are added in cents, so that the total of the screen is always the one of the database.
const withDecimals = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const write = (value) => (Number.isInteger(value) ? whole : withDecimals).format(value);

// "RD$ 12,400", "RD$ 12,400.50" or, for what was given back, "-RD$ 700".
export function formatMoney(value) {
  const amount = roundMoney(value || 0);
  return `${amount < 0 ? "-" : ""}RD$ ${write(Math.abs(amount))}`;
}

// The same without the currency, for a field.
export const formatAmount = (value) => (value === null || value === undefined || value === "" ? "" : write(roundMoney(value)));

// A comma separates the thousands ("6,200") or, before the last one or two digits, the cents ("12,50").
const CENTS_AFTER_COMMA = /^(\d*),(\d{1,2})$/;
const AMOUNT = /^(\d{1,9}|\d{1,3}(,\d{3}){1,2})(\.\d{0,2})?$|^\.\d{1,2}$/;

/** What a person wrote ("6,200", "RD$ 6200.50", "12,50"): 0 when it is empty and null when it is not an amount. */
export function parseMoney(text) {
  const clean = String(text ?? "").replace(/RD\$|\s/gi, "").replace(/,$/, "").replace(CENTS_AFTER_COMMA, "$1.$2");
  if (!clean) return 0;
  return AMOUNT.test(clean) ? Number(clean.replaceAll(",", "")) : null;
}
