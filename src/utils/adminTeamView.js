// The people who work in the shop, in words, for Equipo of Administración.
import { addMonths, countOf, formatThousands, getMonthLabel, getMonthName } from "./businessSummaryView";
import { getMinimumDeliveryDate as getDayKey } from "./deliveryDate";
import { formatMoney } from "./money";
import { getNow } from "./serverTime";

const SHOWN_MONTHS = 3;
// kind: what admin_list_team_work counts for them. An administrator does not have a stage of the work.
const ROLES = {
  seller: { label: "Ventas", stage: "sales", kind: "sold" },
  designer: { label: "Diseño", stage: "design", kind: "designed" },
  quote: { label: "Caja", stage: "quote", kind: "charged" },
  digital_producer: { label: "Producción Digital", stage: "production", kind: "printed" },
  dtf_producer: { label: "Producción DTF", stage: "production", kind: "printed" },
  ploteo_producer: { label: "Producción Ploteo", stage: "production", kind: "printed" },
  delivery: { label: "Entrega", stage: "delivery", kind: "delivered" },
  semi_admin: { label: "Semi-Administrador", stage: "sales", kind: "sold" },
  admin: { label: "Administración", stage: "cancelled" },
};
// The area of before the three of now: nobody new is given it.
const OLD_ROLES = { printer: { label: "Producción", stage: "production", kind: "printed" } };
const countOrders = (value) => countOf(value, "orden", "órdenes");
const KINDS = {
  sold: { verb: "Vendió", unit: "pesos", read: formatMoney, short: formatThousands },
  designed: { verb: "Diseñó", unit: "órdenes", read: countOrders },
  charged: { verb: "Cobró", unit: "órdenes", read: countOrders },
  printed: { verb: "Imprimió", unit: "archivos", read: (value) => countOf(value, "archivo") },
  delivered: { verb: "Entregó", unit: "órdenes", read: countOrders },
};

/** Where somebody can work, to choose it: [{ value, label }]. `current`: the role that a person already has. */
export const getRoleOptions = (current) => Object.entries({ ...ROLES, ...(OLD_ROLES[current] && { [current]: OLD_ROLES[current] }) }).map(([value, { label }]) => ({ value, label }));

/** `person`: a row of listEmployees. `work`: the rows of listTeamWork. */
export function presentPerson(person, work, now = getNow()) {
  const role = ROLES[person.role] || OLD_ROLES[person.role] || { label: "Sin área", stage: "cancelled" };
  const kind = KINDS[role.kind];
  const isRetired = Boolean(person.deleted_at);
  const isActive = !isRetired && person.employment_status !== false;
  const current = `${getDayKey(now).slice(0, 7)}-01`;
  const done = kind ? work.filter((row) => row.person_id === person.id && row.kind === role.kind) : [];
  const months = Array.from({ length: SHOWN_MONTHS }, (_, index) => {
    const month = addMonths(current, index + 1 - SHOWN_MONTHS);
    const value = Number(done.find((row) => row.month === month)?.value || 0);
    return { key: month, label: getMonthLabel(month), value, text: (kind?.short || String)(value), isNow: month === current };
  });
  const [before, thisMonth] = months.slice(-2);

  let fact = { label: "Ve y cambia todo", value: "Acceso completo", note: "" };
  if (isRetired) fact = { label: "Ya no trabaja aquí", value: "De baja", note: "" };
  else if (!isActive) fact = { label: "Desactivado", value: "No puede entrar", note: "" };
  else if (kind) {
    fact = {
      label: `${kind.verb} en ${getMonthName(current)}`,
      value: kind.read(thisMonth.value),
      note: before.value ? `En ${getMonthName(before.key)}: ${kind.read(before.value)}` : `Nada en ${getMonthName(before.key)}`,
    };
  }
  return {
    id: person.id,
    person,
    name: person.name || person.email || "Sin nombre",
    role: role.label,
    stage: isActive ? role.stage : "cancelled",
    state: isRetired ? "De baja" : isActive ? "Activo" : "Desactivado",
    isActive,
    isRetired,
    fact,
    months: kind && months.some((month) => month.value) ? months : null,
    chart: kind ? `${kind.verb} por mes, en ${kind.unit}` : "",
  };
}

/** Who works now first, by area; then who cannot enter and who left. */
export function sortTeam(views) {
  const places = Object.keys({ ...ROLES, ...OLD_ROLES });
  const rank = (view) => (view.isRetired ? 2 : view.isActive ? 0 : 1);
  return [...views].sort((a, b) => rank(a) - rank(b) || places.indexOf(a.person.role) - places.indexOf(b.person.role) || a.name.localeCompare(b.name, "es"));
}
