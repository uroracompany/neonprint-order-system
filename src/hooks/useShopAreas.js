import { useCallback, useEffect, useRef, useState } from "react";
import { listActiveProducers } from "../services/profilesService";
import { listPrinters, listProductionAreas } from "../services/productionService";

const EMPTY = { areas: [], printers: [], people: [], loaded: false, failed: false };
// As the shop names them.
const ORDER = ["ploteo", "dtf", "digital"];
const getPlace = (area) => (ORDER.includes(area.code) ? ORDER.indexOf(area.code) : ORDER.length);

// The departments of Producción for Administración (ADR 0010): who leads each one (area.leader_id), their printers and their people.
export function useShopAreas() {
  const [state, setState] = useState(EMPTY);
  const versionRef = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++versionRef.current;
    const [areas, printers] = await Promise.all([listProductionAreas(), listPrinters()]);
    const people = areas.data ? await listActiveProducers(areas.data.map((area) => area.producer_role)) : null;
    if (version !== versionRef.current) return;
    const error = areas.error || printers.error || people.error;
    if (error) {
      console.warn("No se pudieron cargar los departamentos de Producción:", error.message || error);
      setState((current) => ({ ...current, failed: true }));
      return;
    }
    setState({ areas: [...areas.data].sort((a, b) => getPlace(a) - getPlace(b)), printers: printers.data, people: people.data, loaded: true, failed: false });
  }, []);

  useEffect(() => {
    void refresh();
    return () => { versionRef.current += 1; };
  }, [refresh]);

  return { ...state, refresh };
}
