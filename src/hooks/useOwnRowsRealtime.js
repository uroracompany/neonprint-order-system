import { useEffect, useRef } from "react";
import { registerRealtimeListener } from "../utils/realtimeCoordinator";

// These rows are few and quick to read.
const GAP_MS = 1_000;

/**
 * Reads again what is only of this person ("notifications", "order_assignment_receipts"...) when the database says that it changed.
 * onRow: as in registerRealtimeListener.
 */
export default function useOwnRowsRealtime({ userId, table, refresh, onRow }) {
  const latestRef = useRef({ refresh, onRow });
  useEffect(() => {
    latestRef.current = { refresh, onRow };
  });
  const givesRows = Boolean(onRow);

  useEffect(() => {
    if (!userId) return undefined;
    return registerRealtimeListener({
      userId,
      table,
      gapMs: GAP_MS,
      onChange: async () => {
        try {
          await latestRef.current.refresh();
        } catch (error) {
          console.warn(`No se pudo volver a leer ${table}:`, error?.message || error);
        }
      },
      onRow: givesRows ? (change) => latestRef.current.onRow(change) : undefined,
    });
  }, [givesRows, table, userId]);
}
