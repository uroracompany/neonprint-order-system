// The people who work in the shop, by department, for Equipo of Administración.
import { countOf } from "./businessSummaryView";
import { formatMoney } from "./money";
import { plainText } from "./orderListFilters";

const ORDERS = ["orden", "órdenes"];
/** The departments, in the order of the work. unit: what they finish. */
export const DEPARTMENTS = [
  { key: "sales", name: "Ventas", stage: "sales", unit: ORDERS },
  { key: "design", name: "Diseño", stage: "design", unit: ORDERS },
  { key: "quote", name: "Caja", stage: "quote", unit: ORDERS },
  { key: "production", name: "Producción", stage: "production", unit: ["archivo", "archivos"] },
  { key: "delivery", name: "Entrega", stage: "delivery", unit: ORDERS },
  { key: "admin", name: "Administración", stage: "cancelled" },
];
const ROLES = {
  seller: { label: "Ventas", department: "sales" },
  designer: { label: "Diseño", department: "design" },
  quote: { label: "Caja", department: "quote" },
  digital_producer: { label: "Producción Digital", department: "production", area: "Digital" },
  dtf_producer: { label: "Producción DTF", department: "production", area: "DTF" },
  ploteo_producer: { label: "Producción Ploteo", department: "production", area: "Ploteo" },
  delivery: { label: "Entrega", department: "delivery" },
  semi_admin: { label: "Semi-Administrador", department: "admin", access: "Semi-Administrador" },
  admin: { label: "Administración", department: "admin", access: "Ve y cambia todo" },
};
// The area of before the three of now: nobody new is given it.
const OLD_ROLES = { printer: { label: "Producción", department: "production" } };

export const getRole = (role) => ROLES[role] || OLD_ROLES[role] || { label: "Sin área", department: "admin", access: "Sin área" };
/** Where somebody can work, to choose it: [{ value, label }]. `current`: the role that a person already has. */
export const getRoleOptions = (current) => Object.entries({ ...ROLES, ...(OLD_ROLES[current] && { [current]: OLD_ROLES[current] }) }).map(([value, { label }]) => ({ value, label }));

/** `person`: a row of listEmployees. `work`: the `people` of readTeamProductivity in this month, or null when they could not be read. */
export function presentPerson(person, work) {
  const role = getRole(person.role);
  const department = DEPARTMENTS.find(({ key }) => key === role.department);
  const isRetired = Boolean(person.deleted_at);
  const isActive = !isRetired && person.employment_status !== false;
  const name = person.name || person.email || "Sin nombre";
  let did = role.access || "";
  if (isRetired) did = "De baja";
  else if (!isActive) did = "No puede entrar";
  else if (department.unit && work) {
    const { done = 0, amount = 0 } = work.find((row) => row.id === person.id && row.department === department.key)?.now || {};
    // What a seller sold says more than how many orders, but it is only known with invoices.
    const sold = department.key === "sales" && amount > 0 ? formatMoney(Math.round(amount)) : "";
    did = sold || done ? `${sold || countOf(done, ...department.unit)} este mes` : "Nada este mes";
  }
  return {
    id: person.id,
    person,
    name,
    department: department.key,
    detail: [role.area, did].filter(Boolean).join(" · "),
    isActive,
    isRetired,
    searched: plainText([name, person.email, department.name, role.label].join(" ")),
  };
}

/** Each department with its people, first the ones who can enter. `search`: any words of their name, email, department or area. */
export function groupTeam(views, search = "") {
  const words = plainText(search).split(/\s+/).filter(Boolean);
  const found = views
    .filter(({ searched }) => words.every((word) => searched.includes(word)))
    .sort((one, other) => other.isActive - one.isActive || one.isRetired - other.isRetired || one.name.localeCompare(other.name, "es"));
  return DEPARTMENTS.map((department) => ({ ...department, people: found.filter((view) => view.department === department.key) })).filter(({ people }) => people.length > 0);
}
