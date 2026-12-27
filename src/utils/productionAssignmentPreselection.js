/** A person in the list of who can receive the work of an area. */
export const getReceiverLabel = (person, leaderId) => `${person.name || person.email}${person.id === leaderId ? " (líder)" : ""}`;

// Preselects the owner already chosen for the area, who leads it, or its only active producer.
// The person can still change it; nothing is sent until "Enviar a Producción".
export function getPreselectedAssignments(areas = [], users = [], knownOwners = {}) {
  return areas.reduce((result, area) => {
    const options = users.filter((user) => user.role === area.role);
    const known = [knownOwners[area.code], area.leaderId].find((id) => id && options.some((user) => user.id === id));
    if (known) result[area.code] = known;
    else if (options.length === 1) result[area.code] = options[0].id;
    return result;
  }, {});
}
