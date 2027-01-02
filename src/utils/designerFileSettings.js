import { getPrintType, getPrintTypes } from "./constants";
import { describeWorkPlace } from "./productionWork";

// Name, production area, type and person responsible of each design file. `team` is { areas, producers, designerId }, the last one of
// the order, and `assignments` who already has each area of it: one area has a single person responsible in the whole order.
const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

/** Whoever has it can make, in any area, what they designed (ADR 0023). */
export const MAKER_ROLE = "semi_admin";

export const getAreaProducers = (areaCode, { areas, producers, designerId = null }) => {
  const role = areas.find((area) => area.code === areaCode)?.role;
  return role ? producers.filter((person) => person.role === role || (person.role === MAKER_ROLE && person.id === designerId)) : [];
};

// Whoever has the area in this order, if they still work in it.
function getAreaOwner(areaCode, team, assignments = []) {
  const assignedTo = assignments.find((item) => item.production_area_code === areaCode)?.assigned_to;
  return getAreaProducers(areaCode, team).find((person) => person.id === assignedTo) || null;
}

// Whoever leads the area receives its work, unless the order already has another person for it (ADR 0010).
export function getAreaReceiver(areaCode, team, assignments) {
  const leaderId = team.areas.find((area) => area.code === areaCode)?.leaderId;
  return getAreaOwner(areaCode, team, assignments)
    || (leaderId && getAreaProducers(areaCode, team).find((person) => person.id === leaderId))
    || null;
}

export function getSavedSettings(row, team, assignments) {
  const area = row?.production_area_code || "";
  return { name: row?.public_label || "", area, type: row?.print_type || "", responsible: getAreaOwner(area, team, assignments)?.id || "" };
}

export function changeSettings(settings, field, value, team, assignments) {
  const next = { ...settings, [field]: value };
  if (field !== "area") return next;
  const people = getAreaProducers(value, { ...team, designerId: null });
  // With one person in the area there is nothing to choose.
  const responsible = getAreaReceiver(value, team, assignments) || (people.length === 1 ? people[0] : null);
  return { ...next, type: "", responsible: responsible?.id || "" };
}

export const areSameSettings = (a, b) => a.name.trim() === b.name.trim() && a.area === b.area && a.type === b.type && a.responsible === b.responsible;

// Which ones are missing: ["name", "area", "type", "responsible"].
export function getMissingSettings(settings, team) {
  const missing = [];
  if (!settings.name.trim()) missing.push("name");
  if (!team.areas.some((area) => area.code === settings.area)) missing.push("area");
  if (getPrintTypes(settings.area).length && getPrintType(settings.type)?.area !== settings.area) missing.push("type");
  if (!getAreaProducers(settings.area, team).some((person) => person.id === settings.responsible)) missing.push("responsible");
  return missing;
}

const LABELS = { name: "nombre", area: "área", type: "tipo", responsible: "responsable" };
export const describeMissingSettings = (missing) => (
  missing.length ? `Falta ${listFormat.format(missing.map((key) => LABELS[key]))}` : ""
);

// "banner-frontal_final.pdf" as "Banner frontal final"
export function suggestFileName(fileName) {
  const words = String(fileName || "").replace(/\.[^.]+$/, "").replace(/[-_\s]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The area, the type and the person of a file that is ready, for the ones that still have no area. `items`: [{ settings, missing }].
export function getAreaSuggestion(items, team) {
  const pending = items.filter((item) => item.canEdit && !item.settings.area);
  const model = items.find((item) => !item.missing.length);
  if (!pending.length || !model) return null;
  const area = team.areas.find((item) => item.code === model.settings.area);
  const person = team.producers.find((item) => item.id === model.settings.responsible);
  const place = describeWorkPlace({ production_area_code: area.code, production_area_label: area.label, print_type: model.settings.type });
  const one = pending.length === 1;
  return {
    pending,
    settings: { area: area.code, type: model.settings.type, responsible: person.id },
    text: `${one ? "Falta 1 archivo" : `Faltan ${pending.length} archivos`} por asignar. ¿También ${one ? "es" : "son"} de ${place}, con ${person.name || person.email}?`,
    label: one ? "Sí" : "Sí, a todos",
  };
}
