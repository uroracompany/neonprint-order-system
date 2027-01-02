// The day of Control de caja (ADR 0018): what was received, by person and by way of paying. The payments of a voided invoice do not count, as
// in "Cobrado hoy"; a refund is a payment below zero.
import { METHOD_OPTIONS } from "./invoiceView";
import { roundMoney } from "./money";

const CREDITS = { value: "other", label: "Desde Créditos" };
const WAYS = [...METHOD_OPTIONS, CREDITS];
const getWay = ({ method }) => (METHOD_OPTIONS.some(({ value }) => value === method) ? method : CREDITS.value);

const sum = (payments) => roundMoney(payments.reduce((total, payment) => total + Number(payment.amount), 0));
const sumByWay = (payments) => Object.fromEntries(WAYS.map(({ value }) => [value, sum(payments.filter((payment) => getWay(payment) === value))]));

/** `payments`: the ones of get_cash_count. Answers { ways, people: [{ id, name, amounts, total }], amounts, total, counted, voided }. */
export function getCashCountOf(payments) {
  const counted = payments.filter((payment) => !payment.voided);
  const ids = [...new Set(counted.map((payment) => payment.received_by))];
  return {
    // The three of every day always; Créditos, only when it has something.
    ways: WAYS.filter((way) => way !== CREDITS || counted.some((payment) => getWay(payment) === CREDITS.value)),
    people: ids.map((id) => {
      const own = counted.filter((payment) => payment.received_by === id);
      return { id, name: own[0].received_by_name || "Sin nombre", amounts: sumByWay(own), total: sum(own) };
    }).sort((a, b) => a.name.localeCompare(b.name, "es")),
    amounts: sumByWay(counted),
    total: sum(counted),
    counted,
    voided: payments.filter((payment) => payment.voided),
  };
}
