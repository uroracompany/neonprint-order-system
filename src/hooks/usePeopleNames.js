import { useEffect, useState } from "react";
import { listProfileNames } from "../services/profilesService";

const NOBODY = {};

/** { [profileId]: name } of these people. Only the ones not known yet are asked for; one who cannot be found is "". `ids`: memoized. */
export function usePeopleNames(ids) {
  const [names, setNames] = useState(NOBODY);
  useEffect(() => {
    const missing = [...new Set(ids)].filter((id) => id && !(id in names));
    if (!missing.length) return undefined;
    let current = true;
    listProfileNames(missing).then(({ data }) => {
      if (!current || !data) return;
      const found = Object.fromEntries(data.map((person) => [person.id, person.name || ""]));
      setNames((known) => ({ ...known, ...Object.fromEntries(missing.map((id) => [id, found[id] || ""])) }));
    }, (error) => console.warn("No se pudieron leer los nombres:", error?.message || error));
    return () => { current = false; };
  }, [ids, names]);
  return names;
}
