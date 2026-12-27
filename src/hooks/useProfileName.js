import { useEffect, useState } from "react";
import { getProfileName } from "../services/profilesService";

// Name of whoever has this id. `known`: the name that the order already brings, which saves the question.
export function useProfileName(id, known = "") {
  const [loaded, setLoaded] = useState({ id: null, name: "" });
  useEffect(() => {
    if (known) setLoaded({ id, name: known });
    if (!id || known || loaded.id === id) return undefined;
    let active = true;
    getProfileName(id).then(({ data }) => {
      if (active) setLoaded({ id, name: data?.name || "" });
    }, () => {});
    return () => { active = false; };
  }, [id, known, loaded.id]);
  return known || (loaded.id === id ? loaded.name : "");
}
