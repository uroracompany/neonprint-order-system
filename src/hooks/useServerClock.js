import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { getCreditReminderServerNow, getMonotonicNow } from "../utils/creditReminderTime";

const TICK_MS = 30_000;
const SYNC_MS = 300_000;

/**
 * The time of the server, so that a computer with a wrong clock does not change when something is due.
 * - now: in milliseconds, renewed every half minute. known: false while it is only the time of this computer.
 * - read(): the time at this moment, without asking again. sync(): asks for it; null if it could not be read.
 */
export function useServerClock(enabled) {
  const [{ now, known }, setTime] = useState(() => ({ now: Date.now(), known: false }));
  const clockRef = useRef(null);
  const read = useCallback(() => getCreditReminderServerNow(clockRef.current), []);

  const sync = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_server_time");
    const serverNowMs = error ? NaN : new Date(Array.isArray(data) ? data[0] : data).getTime();
    if (!Number.isFinite(serverNowMs)) {
      console.warn("No se pudo leer la hora del servidor:", error?.message || data);
      return null;
    }
    clockRef.current = { serverNowMs, clientMonotonicMs: getMonotonicNow() };
    setTime({ now: serverNowMs, known: true });
    return serverNowMs;
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    void sync();
    const tick = setInterval(() => {
      const time = read();
      if (time !== null) setTime({ now: time, known: true });
    }, TICK_MS);
    const resync = setInterval(sync, SYNC_MS);
    return () => {
      clearInterval(tick);
      clearInterval(resync);
      clockRef.current = null;
      setTime((current) => ({ ...current, known: false }));
    };
  }, [enabled, read, sync]);

  return { now, known, read, sync };
}
