import { useEffect, useState } from "react";
import { listActiveProfilesByRoles } from "../services/profilesService";

const NOTHING = { role: null, list: null, failed: false };

/**
 * Who works in a section, to choose one: { list, failed, retry }; `list` is null while it loads. role: "designer", or null for
 * none. meId: Administración can also keep it, so it goes first as "Yo".
 */
export function useRolePeople(role, { meId = null } = {}) {
  const [state, setState] = useState(NOTHING);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!role) return undefined;
    let current = true;
    setState(NOTHING);
    listActiveProfilesByRoles([role]).then(({ data, error }) => {
      if (!current) return;
      if (error) console.warn("No se pudieron cargar las personas:", error.message);
      const people = (data || []).filter((person) => person.id !== meId);
      setState({ role, list: error ? null : [...(meId ? [{ id: meId, name: "Yo" }] : []), ...people], failed: Boolean(error) });
    });
    return () => { current = false; };
  }, [attempt, meId, role]);
  // The ones of another section are not shown while the new ones arrive.
  const { list, failed } = state.role === role ? state : NOTHING;
  return { list, failed, retry: () => setAttempt((count) => count + 1) };
}
