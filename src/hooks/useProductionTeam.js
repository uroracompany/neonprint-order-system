import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadProductionTeam } from "../utils/productionAssignmentOptions";

const EMPTY = { areas: [], producers: [], status: "loading" };

// The production areas and who works in each one. `status`: loading, ready or failed. `designerId`: who designed the order, who may
// also make it.
export function useProductionTeam(designerId = null) {
  const [team, setTeam] = useState(EMPTY);
  const versionRef = useRef(0);

  const load = useCallback(async () => {
    const version = ++versionRef.current;
    setTeam(EMPTY);
    try {
      const loaded = await loadProductionTeam();
      if (version === versionRef.current) setTeam({ ...loaded, status: "ready" });
    } catch (error) {
      console.warn("No se pudieron cargar las áreas de Producción:", error?.message || error);
      if (version === versionRef.current) setTeam({ ...EMPTY, status: "failed" });
    }
  }, []);

  useEffect(() => {
    void load();
    return () => { versionRef.current += 1; };
  }, [load]);

  return { team: useMemo(() => ({ ...team, designerId }), [designerId, team]), reload: load };
}
