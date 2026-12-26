import { useCallback, useEffect, useRef, useState } from "react";
import { listActiveProducers } from "../services/profilesService";
import { listPrinters, readProductionArea } from "../services/productionService";
import { PRINTER_AREA } from "../utils/constants";

const EMPTY = { area: null, printers: [], people: [], loaded: false, failed: false };

// What Administración decides of the area with printers (ADR 0010): who can lead it, who does (area.leader_id) and its printers.
export function useProductionRoom() {
  const [state, setState] = useState(EMPTY);
  const versionRef = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++versionRef.current;
    const [area, printers] = await Promise.all([readProductionArea(PRINTER_AREA), listPrinters()]);
    const people = area.data ? await listActiveProducers([area.data.producer_role]) : null;
    if (version !== versionRef.current) return;
    const error = area.error || printers.error || (people ? people.error : new Error("Área no encontrada"));
    if (error) {
      console.warn("No se pudo cargar la sala de Producción:", error.message || error);
      setState((current) => ({ ...current, failed: true }));
      return;
    }
    setState({ area: area.data, printers: printers.data, people: people.data, loaded: true, failed: false });
  }, []);

  useEffect(() => {
    void refresh();
    return () => { versionRef.current += 1; };
  }, [refresh]);

  return { ...state, refresh };
}
