// The people that Administración adds, changes or retires: employees and clients. Each function answers { data, error }, with the
// message of the server ready to be read.
import { supabase } from "../../supabaseClient";
import { adminApiFetch } from "../utils/adminApi";
import { normalizeClientPhone, searchClients } from "../utils/clients";
import { FRIENDLY_TIMEOUT_MESSAGE, isTimeoutError } from "../utils/errorUtils";

const USERS_PAGE = 500;
const MAX_PAGES = 100;

async function ask(action, values, failure) {
  try {
    const { response, result } = await adminApiFetch("/api/admin", { action, ...values });
    if (response.ok && !result?.error) return { data: result, error: null };
    return { data: null, error: new Error(result?.error || failure) };
  } catch (error) {
    console.warn(failure, error?.message || error);
    return { data: null, error: new Error(isTimeoutError(error) ? FRIENDLY_TIMEOUT_MESSAGE : failure) };
  }
}

/** Every employee, also the ones that left. */
export async function listEmployees() {
  const people = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { data, error } = await ask("list-users", { page, pageSize: USERS_PAGE }, "No se pudo cargar el equipo.");
    if (error) return { data: null, error };
    people.push(...(data.users || []));
    if (!data.users?.length || people.length >= Number(data.total || 0)) break;
  }
  return { data: people, error: null };
}

/** `form`: { name, email, role, password }; an employee that exists keeps their password if it is empty. */
export const saveEmployee = (id, { name, email, role, password }) => ask(
  id ? "update-user" : "create-user",
  { ...(id ? { userId: id } : {}), name: name.trim(), email: email.trim(), role, ...(password ? { password } : {}) },
  "No se pudo guardar el empleado.",
);
export const setEmployeeActive = (id, isActive) => ask("set-user-status", { userId: id, employment_status: isActive }, "No se pudo cambiar su acceso.");
export const restoreEmployee = (id) => ask("restore-user", { userId: id }, "No se pudo restaurar al empleado.");

/** An employee who still has work cannot leave: first it goes to somebody else. */
export async function retireEmployee(id) {
  const failure = "No se pudo dar de baja al empleado.";
  const { data, error } = await ask("retirement-preflight", { userId: id }, failure);
  if (error) return { data: null, error };
  if (!data.canRetire) {
    const pending = data.responsibilities?.length || 0;
    return { data: null, error: new Error(`Todavía tiene ${pending} ${pending === 1 ? "trabajo" : "trabajos"} a su nombre. Pásaselos a otra persona primero.`) };
  }
  return ask("retire-user", { userId: id }, failure);
}

export const retireClient = (id) => ask("retire-client", { clientId: id }, "No se pudo dar de baja al cliente.");
export const restoreClient = (id) => ask("restore-client", { clientId: id }, "No se pudo restaurar al cliente.");

/** `payload`: the one of validateClientForm. Two clients cannot have the same phone. */
export async function updateClient(id, payload) {
  try {
    const phone = normalizeClientPhone(payload.phone);
    const found = phone ? await searchClients(supabase, payload.phone, 10) : [];
    const other = found.find((client) => client.id !== id && normalizeClientPhone(client.phone) === phone);
    if (other) return { data: null, error: new Error(`Ese número ya es de ${other.name}.`) };
  } catch (error) {
    return { data: null, error };
  }
  return supabase.from("clients").update(payload).eq("id", id).select().single();
}

/** The latest orders of a client, in what they are now. */
export const listClientOrders = (id, select, count) => supabase.from("orders").select(select).eq("client_id", id).order("created_at", { ascending: false }).limit(count);

/** What a client was billed since a date: [{ total, sent_at }]. */
export const listClientPurchases = (id, since) => supabase
  .from("order_invoices")
  .select("total,sent_at")
  .eq("client_id", id)
  .in("status", ["sent", "partial", "paid", "credit"])
  .gte("sent_at", since);
