import { useEffect, useState } from "react";

const CHECK_EVERY_MS = 10 * 60_000;
// Coming back to the window looks again, unless it has just been done.
const FOCUS_GAP_MS = 60_000;
const ENTRY = /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/;

const getOwnEntry = () => document.querySelector('script[type="module"][src]')?.getAttribute("src") || null;

// The program that the server gives now; null when it does not answer with the page (no internet, a check of the browser).
async function readServedEntry() {
  try {
    const response = await fetch("/index.html", { cache: "no-store" });
    return response.ok ? (await response.text()).match(ENTRY)?.[1] || null : null;
  } catch {
    return null;
  }
}

/** Whether the system changed since this window was opened: it goes on with the old program until it is reloaded (ADR 0017). */
export default function useNewVersion(enabled) {
  const [isOld, setIsOld] = useState(false);
  useEffect(() => {
    const own = getOwnEntry();
    if (!enabled || isOld || !own) return undefined;
    let active = true;
    let lastCheck = performance.now();
    const check = async () => {
      if (document.hidden) return;
      lastCheck = performance.now();
      const served = await readServedEntry();
      if (active && served && served !== own) setIsOld(true);
    };
    const onReturn = () => {
      if (performance.now() - lastCheck > FOCUS_GAP_MS) void check();
    };
    const timer = setInterval(check, CHECK_EVERY_MS);
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [enabled, isOld]);
  return isOld;
}
