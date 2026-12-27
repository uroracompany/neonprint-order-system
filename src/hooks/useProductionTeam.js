import { useCallback, useEffect, useRef, useState } from "react";
import { loadActiveProducers, loadProductionAreaOptions } from "../utils/productionAssignmentOptions";

const EMPTY = { areas: [], producers: [], status: "loading" };

// The production areas and who works in each one. `status`: loading, ready or failed.
export function useProductionTeam() {
  const [team, setTeam] = useState(EMPTY);
  const versionRef = useRef(0);

  const load = useCallback(async () => {
    const version = ++versionRef.current;
    setTeam(EMPTY);
    try {
      const areas = await loadProductionAreaOptions();
      const producers = await loadActiveProducers([...new Set(areas.map((area) => area.role).filter(Boolean))]);
      if (version === versionRef.current) setTeam({ areas, producers, status: "ready" });
    } catch (error) {
      console.warn("No se pudieron cargar las áreas de Producción:", error?.message || error);
      if (version === versionRef.current) setTeam({ ...EMPTY, status: "failed" });
    }
  }, []);

  useEffect(() => {
    void load();
    return () => { versionRef.current += 1; };
  }, [load]);

  return { team, reload: load };
}
