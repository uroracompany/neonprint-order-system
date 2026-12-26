import { useCallback, useEffect, useState } from "react";
import { syncServerTime } from "../services/serverTimeService";
import { getServerNow } from "../utils/serverTime";

const TICK_MS = 30_000;
const SYNC_MS = 300_000;

/**
 * The time of the server, so that a computer with a wrong clock does not change when something is due.
 * - now: in milliseconds, renewed every half minute. known: false while it is only the time of this computer.
 * - read(): the time at this moment, without asking again. sync(): asks for it; null if it could not be read.
 */
export function useServerClock(enabled) {
  const [{ now, known }, setTime] = useState(() => ({ now: Date.now(), known: false }));
  const sync = useCallback(async () => {
    const time = await syncServerTime();
    if (time !== null) setTime({ now: time, known: true });
    return time;
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    void sync();
    const tick = setInterval(() => {
      const time = getServerNow();
      if (time !== null) setTime({ now: time, known: true });
    }, TICK_MS);
    const resync = setInterval(sync, SYNC_MS);
    return () => {
      clearInterval(tick);
      clearInterval(resync);
      setTime((current) => ({ ...current, known: false }));
    };
  }, [enabled, sync]);

  return { now, known, read: getServerNow, sync };
}
