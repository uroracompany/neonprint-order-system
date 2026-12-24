// Name, production area and person responsible of each design file. `team` is { areas, producers } and `assignments` who
// already has each area of the order: one area has a single person responsible in the whole order.
const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

export const getAreaProducers = (areaCode, { areas, producers }) => {
  const role = areas.find((area) => area.code === areaCode)?.role;
  return role ? producers.filter((person) => person.role === role) : [];
};

// Whoever has the area in this order, if they still work in it.
export function getAreaOwner(areaCode, team, assignments = []) {
  const assignedTo = assignments.find((item) => item.production_area_code === areaCode)?.assigned_to;
  return getAreaProducers(areaCode, team).find((person) => person.id === assignedTo) || null;
}

export function getSavedSettings(row, team, assignments) {
  const area = row?.production_area_code || "";
  return { name: row?.public_label || "", area, responsible: getAreaOwner(area, team, assignments)?.id || "" };
}

export function changeSettings(settings, field, value, team, assignments) {
  const next = { ...settings, [field]: value };
  if (field !== "area") return next;
  const people = getAreaProducers(value, team);
  // With one person in the area there is nothing to choose.
  const responsible = getAreaOwner(value, team, assignments) || (people.length === 1 ? people[0] : null);
  return { ...next, responsible: responsible?.id || "" };
}

export const areSameSettings = (a, b) => a.name.trim() === b.name.trim() && a.area === b.area && a.responsible === b.responsible;

// Which of the three is missing: ["name", "area", "responsible"].
export function getMissingSettings(settings, team) {
  const missing = [];
  if (!settings.name.trim()) missing.push("name");
  if (!team.areas.some((area) => area.code === settings.area)) missing.push("area");
  if (!getAreaProducers(settings.area, team).some((person) => person.id === settings.responsible)) missing.push("responsible");
  return missing;
}

const LABELS = { name: "nombre", area: "área", responsible: "responsable" };
export const describeMissingSettings = (missing) => (
  missing.length ? `Falta ${listFormat.format(missing.map((key) => LABELS[key]))}` : ""
);

// "banner-frontal_final.pdf" as "Banner frontal final"
export function suggestFileName(fileName) {
  const words = String(fileName || "").replace(/\.[^.]+$/, "").replace(/[-_\s]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The area and the person of a file that is ready, for the ones that still have no area. `items`: [{ settings, missing }].
export function getAreaSuggestion(items, team) {
  const pending = items.filter((item) => item.canEdit && !item.settings.area);
  const model = items.find((item) => !item.missing.length);
  if (!pending.length || !model) return null;
  const area = team.areas.find((item) => item.code === model.settings.area);
  const person = team.producers.find((item) => item.id === model.settings.responsible);
  const one = pending.length === 1;
  return {
    pending,
    settings: { area: area.code, responsible: person.id },
    text: `${one ? "Falta 1 archivo" : `Faltan ${pending.length} archivos`} por asignar. ¿También ${one ? "es" : "son"} de ${area.label}, con ${person.name || person.email}?`,
    label: one ? "Sí" : "Sí, a todos",
  };
}
