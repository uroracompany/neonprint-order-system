// What Analítica says first: if each part of the business goes well, and the three things that move it the most now.
import { formatTime } from "./businessPeriods";
import { countOf, formatPercent, roundThousands } from "./businessSummaryView";
import { formatMoney } from "./money";

// From which value something goes well, and from which one it only needs care; under it, somebody has to look at it.
const LEVELS = {
  sales: [2, -6],
  profit: [0.18, 0.06],
  // The sooner, the better.
  collect: [-15, -30],
  clients: [0, -10],
  onTime: [0.9, 0.78],
  // How much more than always the slowest stage takes.
  flow: [-0.25, -0.9],
};
const getState = (key, value) => (value === null || value === undefined ? null : value >= LEVELS[key][0] ? "good" : value >= LEVELS[key][1] ? "care" : "bad");
// Only a percent can be judged, and from a few there is none.
const percentOf = ({ change, isFew }) => (isFew ? null : change);
const signed = (change) => `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change)}%`;
const DAYS_TO_JUDGE = 14;
const DAYS_TO_KNOW_CLIENTS = 90;

function getSales({ hasMoney, money, orders, ordersNote }) {
  const change = hasMoney ? money?.billedNote.change ?? null : percentOf(ordersNote);
  const now = hasMoney ? { value: formatMoney(money?.billed), text: "facturado" } : { value: orders.toLocaleString("en-US"), text: "órdenes nuevas" };
  return { key: "sales", go: "money", name: hasMoney ? "Ventas" : "Órdenes", ...(change === null ? now : { value: signed(change), text: "contra el periodo anterior" }), state: getState("sales", change) };
}

function getProfit({ money, moneyKnown }) {
  const sign = { key: "profit", go: "money", name: "Ganancia" };
  if (!money) return { ...sign, value: "Sin facturas", text: "empieza con la primera", state: null };
  if (!money.costs) return { ...sign, value: "Sin gastos", text: "escríbelos para saberla", state: null };
  const share = money.costs.shareUntilNow;
  if (share === null) return { ...sign, value: "Sin ventas", text: "todavía", state: null };
  return { ...sign, value: share > 0 ? formatPercent(share) : "Aún no hay", text: share > 0 ? "de cada venta, a este ritmo" : "no cubre los gastos", state: moneyKnown < DAYS_TO_JUDGE ? null : getState("profit", share) };
}

function getCollect({ money }) {
  const sign = { key: "collect", go: "money", name: "Cobro" };
  if (!money) return { ...sign, value: "Sin facturas", text: "empieza con la primera", state: null };
  const days = money.daysToCollect;
  if (days === null) return { ...sign, value: formatMoney(money.owed), text: "te deben hoy", state: null };
  return { ...sign, value: countOf(days, "día"), text: "tardas en cobrar", state: getState("collect", -days) };
}

function getFlow({ work: { stuck, longest } }) {
  const sign = { key: "flow", go: "work", name: "Flujo de trabajo" };
  if (stuck) return { ...sign, value: stuck.name, text: `tarda ${formatTime(stuck.extra)} más que siempre`, state: getState("flow", -stuck.extra / stuck.usual) };
  if (longest?.usual) return { ...sign, value: "Parejo", text: "ninguna etapa se atrasa", state: "good" };
  return { ...sign, value: longest?.name || "Sin datos", text: longest ? "es la etapa más larga" : "todavía", state: null };
}

const WEAK = {
  profit: () => "queda poca ganancia",
  collect: () => "se cobra lento",
  clients: () => "vinieron menos clientes",
  onTime: () => "se entrega tarde",
  flow: ({ work }) => `${work.stuck.name} frena el trabajo`,
};
const START = { good: "El negocio crece", care: "El negocio se mantiene", bad: "Las ventas bajaron" };

/** { title, signs: [{ key, go, name, value, text, state }] }. `state`: "good", "care", "bad" or null when it cannot be told yet. */
export function getHealth(view) {
  const { clients, work, known } = view;
  const change = percentOf(clients.totalNote);
  const signs = [
    getSales(view),
    getProfit(view),
    getCollect(view),
    { key: "clients", go: "clients", name: "Clientes", value: clients.total.toLocaleString("en-US"), text: change === null ? "hicieron pedidos" : `${signed(change)} contra antes`, state: getState("clients", change) },
    { key: "onTime", go: "work", name: "Puntualidad", value: work.onTimeText, text: work.onTimeText === "Sin datos" ? "todavía" : "se entrega a tiempo", state: known < DAYS_TO_JUDGE ? null : getState("onTime", work.onTime) },
    getFlow(view),
  ];
  const [sales, ...others] = signs;
  const weak = others.find(({ state }) => state === "bad") || others.find(({ state }) => state === "care");
  let title;
  if (!sales.state) title = known >= DAYS_TO_KNOW_CLIENTS ? "Así va tu negocio" : "Tu negocio empieza a contarse";
  else title = `${START[sales.state]}${weak ? `${sales.state === "bad" ? " y" : ", pero"} ${WEAK[weak.key](view)}` : sales.state === "bad" ? ", lo demás va en orden" : " y todo va en orden"}`;
  return { title, signs };
}

/** The three things that move the business the most now: [{ key, go, icon, title, text, label }]. */
export function getFindings({ work, clients, money, projection, known, hasMoney }) {
  const { stuck, lead, busy } = work;
  const leaving = clients.groups.find(({ key }) => key === "leaving");
  const [room] = projection.rooms;
  const [first] = clients.top;
  const list = [
    stuck && {
      key: "flow",
      go: "work",
      icon: "clock",
      title: `${stuck.name} es el cuello de botella`,
      text: `Pasó de ${formatTime(stuck.usual)} a ${formatTime(stuck.time)}.${lead > stuck.extra ? ` Si vuelve a lo de siempre, una orden sale en ${formatTime(lead - stuck.extra)} en vez de ${formatTime(lead)}.` : ""}`,
    },
    leaving.clients > 0 && known > DAYS_TO_KNOW_CLIENTS && {
      key: "leaving",
      go: "clients",
      icon: "people",
      title: `${countOf(leaving.clients, "cliente bueno", "clientes buenos")} se ${leaving.clients === 1 ? "está" : "están"} perdiendo`,
      text: `En el año ${clients.isByAmount ? `compraron ${formatMoney(leaving.amount)}` : `hicieron ${countOf(leaving.orders, "pedido")}`}. Llevan más de 45 días sin pedir.`,
    },
    room && known >= 300 && room.months < 12 && {
      key: "room",
      go: "future",
      icon: "print",
      title: `${room.name} ${room.when.toLowerCase()}`,
      text: `Hace ${countOf(room.weekly, "trabajo")} por semana y en sus mejores semanas hizo ${room.best}.`,
    },
    first && known > DAYS_TO_KNOW_CLIENTS && {
      key: "top",
      go: "clients",
      icon: "goal",
      title: `Tus 3 mejores clientes son el ${formatPercent(clients.first3)}`,
      text: `El mayor es ${first.name}, con ${formatPercent(first.share)} de ${clients.isByAmount ? "la venta" : "los pedidos"} del año.`,
    },
    money?.owed > 0 && { key: "owed", go: "money", icon: "cash", title: `Te deben ${formatMoney(money.owed)}`, text: "Es dinero ya trabajado que todavía no entra a la caja." },
    !hasMoney && { key: "invoices", go: "money", icon: "receipt", title: "Falta el dinero", text: "Con la primera factura verás lo que vendes, lo que cobras y lo que te deben." },
    busy.peak && { key: "hours", go: "work", icon: "clock", title: `La hora más fuerte es el ${busy.peak.day} a las ${busy.peak.hour}`, text: "Es cuando entran más órdenes nuevas." },
  ];
  const LABELS = { work: "Ver Operación", clients: "Ver Clientes", future: "Ver Proyección", money: "Ver Dinero" };
  return list.filter(Boolean).slice(0, 3).map((item) => ({ ...item, label: LABELS[item.go] }));
}
