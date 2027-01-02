import { getAreaProducers } from "./designerFileSettings";

/** A person in the list of who can receive the work of an area. */
export const getReceiverLabel = (person, leaderId) => `${person.name || person.email}${person.id === leaderId ? " (líder)" : ""}`;

// Preselects the owner already chosen for the area, who leads it, or its only active producer. `team`: as in getAreaProducers.
// The person can still change it; nothing changes until they confirm it.
export function getPreselectedAssignments(areas, team, knownOwners = {}) {
  return areas.reduce((result, area) => {
    const options = getAreaProducers(area.code, team);
    const known = [knownOwners[area.code], area.leaderId].find((id) => id && options.some((user) => user.id === id));
    if (known) result[area.code] = known;
    else if (options.length === 1) result[area.code] = options[0].id;
    return result;
  }, {});
}
