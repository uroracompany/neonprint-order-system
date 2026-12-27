// Asks the server what time it is and keeps it for the whole app (utils/serverTime).
import { supabase } from "../../supabaseClient";
import { setServerTime } from "../utils/serverTime";

const SYNC_MS = 300_000;

// Answers the time in milliseconds; null if it could not be read, and then the last one known goes on.
export async function syncServerTime() {
  const { data, error } = await supabase.rpc("get_server_time");
  const serverNowMs = error ? NaN : new Date(Array.isArray(data) ? data[0] : data).getTime();
  if (!Number.isFinite(serverNowMs)) {
    console.warn("No se pudo leer la hora del servidor:", error?.message || data);
    return null;
  }
  setServerTime(serverNowMs);
  return serverNowMs;
}

// While someone is signed in. Also when they come back to the page: a computer that slept can lose count.
export function keepServerTime() {
  const sync = () => { if (!document.hidden) syncServerTime().catch(() => {}); };
  sync();
  const timer = setInterval(sync, SYNC_MS);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("online", sync);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("online", sync);
  };
}
