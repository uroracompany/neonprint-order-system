import { useCallback, useEffect, useRef, useState } from "react";

const EMPTY = { data: null, failed: false };

/**
 * Something read from the server that is shown until there is a newer answer: an old one never wins, and what is on screen stays
 * if it cannot be read again.
 * - read(): a stable function that answers { data, error }. enabled: whether it can be asked for yet. name: for the log.
 * `refresh()` answers whether it could be read. `failed`: there is nothing to show because it could not.
 */
export function useLatestRead(read, { enabled = true, name = "los datos" } = {}) {
  const [state, setState] = useState(EMPTY);
  const [isReading, setIsReading] = useState(false);
  const versionRef = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++versionRef.current;
    setIsReading(true);
    const { data, error } = await Promise.resolve(read()).catch((problem) => ({ data: null, error: problem }));
    if (version !== versionRef.current) return true;
    setIsReading(false);
    if (error) {
      console.warn(`No se pudieron leer ${name}:`, error.message || error);
      setState((current) => ({ ...current, failed: !current.data }));
      return false;
    }
    setState({ data, failed: false });
    return true;
  }, [name, read]);

  useEffect(() => {
    if (!enabled) return undefined;
    void refresh();
    return () => { versionRef.current += 1; };
  }, [enabled, refresh]);

  return { ...state, loading: !state.data && !state.failed, isReading, refresh };
}
