// The people who work in the shop, by department, for Equipo of Administración.
import { plainText } from "./orderListFilters";

const ORDERS = ["orden", "órdenes"];
/** The departments, in the order of the work. unit: what they finish. */
export const DEPARTMENTS = [
  { key: "sales", name: "Ventas", stage: "sales", unit: ORDERS },
  { key: "design", name: "Diseño", stage: "design", unit: ORDERS },
  { key: "billing", name: "Control de facturación", stage: "sales", unit: ["factura", "facturas"] },
  { key: "quote", name: "Caja", stage: "quote", unit: ORDERS },
  { key: "production", name: "Producción", stage: "production", unit: ["archivo", "archivos"] },
  { key: "delivery", name: "Entrega", stage: "delivery", unit: ORDERS },
  { key: "admin", name: "Administración", stage: "cancelled" },
];
const NOTHING = { value: 0, text: "", move: null };
const ROLES = {
  designer: { label: "Diseño", department: "design" },
  billing: { label: "Control de facturación", department: "billing" },
  quote: { label: "Caja", department: "quote" },
  digital_producer: { label: "Producción Digital", department: "production", area: "Digital" },
  dtf_producer: { label: "Producción DTF", department: "production", area: "DTF" },
  ploteo_producer: { label: "Producción Ploteo", department: "production", area: "Ploteo" },
  delivery: { label: "Entrega", department: "delivery" },
  semi_admin: { label: "Semi-Administrador", department: "admin", access: "Semi-Administrador" },
  admin: { label: "Administración", department: "admin", access: "Ve y cambia todo" },
};
// The ones of before: the area without a name, and Ventas until the designers attended the clients (ADR 0022). Nobody new is given them.
const OLD_ROLES = {
  seller: { label: "Ventas", department: "sales" },
  printer: { label: "Producción", department: "production" },
};

export const getRole = (role) => ROLES[role] || OLD_ROLES[role] || { label: "Sin área", department: "admin", access: "Sin área" };
/** Where somebody can work, to choose it: [{ value, label }]. `current`: the role that a person already has. */
export const getRoleOptions = (current) => Object.entries({ ...ROLES, ...(OLD_ROLES[current] && { [current]: OLD_ROLES[current] }) }).map(([value, { label }]) => ({ value, label }));

/** `person`: a row of listEmployees. `status`: what is said of who has no numbers: they cannot enter, or what they are for. */
export function presentPerson(person) {
  const role = getRole(person.role);
  const department = DEPARTMENTS.find(({ key }) => key === role.department);
  const isRetired = Boolean(person.deleted_at);
  const isActive = !isRetired && person.employment_status !== false;
  const name = person.name || person.email || "Sin nombre";
  let status = role.access || "";
  if (isRetired) status = "De baja";
  else if (!isActive) status = "No puede entrar";
  return {
    id: person.id,
    person,
    name,
    email: person.email || "",
    department: department.key,
    stage: department.stage,
    area: role.area || "",
    status,
    isActive,
    isRetired,
    searched: plainText([name, person.email, department.name, role.label].join(" ")),
  };
}

/**
 * Each department with its people: first the ones who can enter, and among them who did the most.
 * - search: any words of their name, email, department or area.
 * - numbers: the departments of presentProductivity, or null when they could not be read. Each department then has its `numbers`, and
 *   each person `did`: what they finished ({ value, text, move }), how much that is beside who did the most (`share`) and what waits.
 */
export function groupTeam(views, { search = "", numbers = null } = {}) {
  const words = plainText(search).split(/\s+/).filter(Boolean);
  const found = views.filter(({ searched }) => words.every((word) => searched.includes(word)));
  return DEPARTMENTS.map((department) => {
    const all = numbers?.find(({ key }) => key === department.key) || null;
    const most = Math.max(...(all?.people || []).map(({ main }) => main.value), 1);
    const people = found.filter((view) => view.department === department.key).map((view) => {
      if (!all || !view.isActive) return { ...view, did: null };
      const { main = NOTHING, waiting = 0 } = all.people.find(({ id }) => id === view.id) || {};
      return { ...view, did: { ...main, share: main.value / most, waiting: waiting || 0 } };
    });
    people.sort((one, other) => other.isActive - one.isActive || one.isRetired - other.isRetired
      || (other.did?.value || 0) - (one.did?.value || 0) || one.name.localeCompare(other.name, "es"));
    return { ...department, numbers: all, people };
  }).filter(({ people }) => people.length > 0);
}
