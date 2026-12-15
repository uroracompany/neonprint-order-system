// Preselects the owner already chosen for the area, or the only active producer of that area.
// The person can still change it; nothing is sent until "Enviar a Producción".
export function getPreselectedAssignments(areas = [], users = [], knownOwners = {}) {
  return areas.reduce((result, area) => {
    const options = users.filter((user) => user.role === area.role);
    const known = knownOwners[area.code];
    if (known && options.some((user) => user.id === known)) result[area.code] = known;
    else if (options.length === 1) result[area.code] = options[0].id;
    return result;
  }, {});
}
