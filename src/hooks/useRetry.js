import { useEffect, useRef } from "react";

const WAITS_MS = [10_000, 30_000, 60_000];

/** Tries again by itself what could not be read: a few times, each one later. `failed` goes back to false while it tries. */
export function useRetry(failed, retry) {
  const triesRef = useRef(0);
  const latestRef = useRef(retry);
  useEffect(() => { latestRef.current = retry; });
  useEffect(() => {
    const wait = WAITS_MS[triesRef.current];
    if (!failed || !wait) return undefined;
    const timer = setTimeout(() => {
      triesRef.current += 1;
      latestRef.current();
    }, wait);
    return () => clearTimeout(timer);
  }, [failed]);
}
