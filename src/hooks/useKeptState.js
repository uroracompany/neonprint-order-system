import { useCallback, useSyncExternalStore } from "react";

const values = new Map();
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const notify = () => listeners.forEach((listener) => listener());

/**
 * useState whose value waits while its component is not on screen: what was being written, or an upload that goes on.
 * It lasts until the tab is closed. `key` says whose value it is; `initial` has to be always the same object.
 */
export function useKeptState(key, initial) {
  const read = useCallback(() => (values.has(key) ? values.get(key) : initial), [initial, key]);
  const value = useSyncExternalStore(subscribe, read);
  const setValue = useCallback((next) => {
    const result = typeof next === "function" ? next(read()) : next;
    if (result === initial) values.delete(key);
    else values.set(key, result);
    notify();
  }, [initial, key, read]);
  return [value, setValue];
}

// When the person signs out: nothing of theirs waits for whoever comes next.
export function forgetKeptState() {
  values.clear();
  notify();
}
