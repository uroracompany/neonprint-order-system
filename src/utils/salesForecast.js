// What the next months would sell if everything goes on like until now.
import { addMonths } from "./businessSummaryView";

const mean = (list) => list.reduce((total, value) => total + value, 0) / (list.length || 1);
const monthOf = (month) => month.slice(5, 7);
// The growth slows down each month and the season counts a little less than what was seen, so that it does not promise too much.
const SLOWER = 0.92;
const SEASON = 0.75;
// Eight out of ten fall inside this many times what the past months missed by.
const EIGHT_OF_TEN = 1.28;
const LEAST_MISS = 0.06;

/**
 * `months`: the full ones in order, [{ month: "2026-11-01", value }]. Answers the `count` after them: [{ month, value, low, high }].
 * It is a straight line over the logarithm, so it grows by a percent, with what each month of the year usually adds or takes away.
 */
export function forecastSales(months, count) {
  const logs = months.map(({ value }) => Math.log(Math.max(1, value)));
  const middle = (months.length - 1) / 2;
  const average = mean(logs);
  const slope = mean(logs.map((value, index) => (index - middle) * (value - average))) / (mean(logs.map((_, index) => (index - middle) ** 2)) || 1);
  const trendAt = (index) => average + slope * (index - middle);
  const seasonOf = (month) => {
    const same = months.flatMap((item, index) => (monthOf(item.month) === monthOf(month) ? [logs[index] - trendAt(index)] : []));
    return SEASON * mean(same);
  };
  const miss = Math.sqrt(mean(months.map(({ month }, index) => (logs[index] - trendAt(index) - seasonOf(month)) ** 2)));
  let ahead = 0;
  return Array.from({ length: count }, (_, index) => {
    const month = addMonths(months.at(-1).month, index + 1);
    ahead += SLOWER ** index;
    const value = trendAt(months.length - 1 + ahead) + seasonOf(month);
    const wide = EIGHT_OF_TEN * Math.max(LEAST_MISS, miss) * Math.sqrt(1 + index / 5);
    return { month, value: Math.exp(value), low: Math.exp(value - wide), high: Math.exp(value + wide) };
  });
}
