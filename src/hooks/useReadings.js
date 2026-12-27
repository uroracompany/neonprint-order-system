import { useCallback, useEffect, useRef } from "react";
import { mayBeAnything } from "../utils/orderChanges";
import { forgetReader, startReading } from "../utils/freshness";

// With more changes than these, everything is read.
const MAX_CHANGED = 10;

/**
 * The readings of a list that changes while it is being read. An answer is shown unless a newer one already was, so a list also
 * moves forward when the server is slower than the changes, and what changed stays waiting until an answer that has it is shown.
 * `begin(changes)` answers { ids, accept, fail }: ids are the orders to read, or null for all of them; `accept()` says whether to
 * show the answer, and `fail(error)` whether the failure is the latest word. `reset()`: the list is another one.
 */
export function useReadings() {
  const ref = useRef(null);
  if (ref.current == null) ref.current = { asked: 0, shown: 0, waiting: null };

  const reset = useCallback(() => {
    const readings = ref.current;
    readings.asked += 1;
    readings.shown = readings.asked;
    readings.waiting = null;
    forgetReader(readings);
  }, []);
  useEffect(() => () => forgetReader(ref.current), []);

  const begin = useCallback((changes) => {
    const readings = ref.current;
    const version = ++readings.asked;
    if (mayBeAnything(changes)) readings.waiting = null;
    else if (readings.waiting) {
      changes.forEach(({ id }) => readings.waiting.add(id));
      if (readings.waiting.size > MAX_CHANGED) readings.waiting = null;
    }
    const end = startReading(readings);
    return {
      ids: readings.waiting && [...readings.waiting],
      accept: () => {
        end(true);
        if (version <= readings.shown) return false;
        readings.shown = version;
        if (version === readings.asked) readings.waiting = new Set();
        return true;
      },
      fail: (error) => {
        const isLatest = version === readings.asked;
        // What this database does not have is not slowness.
        end(!isLatest || /^(PGRST2|42)/.test(error?.code));
        return isLatest;
      },
    };
  }, []);

  return { begin, reset };
}
