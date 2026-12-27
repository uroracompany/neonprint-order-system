// Whether what the lists show may be old, because the server did not answer them in time. ConnectionStatusBanner says it.
const SLOW_MS = 8_000;

const late = new Set();
const listeners = new Set();

function mark(reader, isLate) {
  if (late.has(reader) === isLate) return;
  if (isLate) late.add(reader);
  else late.delete(reader);
  listeners.forEach((listener) => listener());
}

/** A list starts to read. `reader`: something of its own, always the same. Answers what to call with whether it could: `end(ok)`. */
export function startReading(reader) {
  const timer = setTimeout(() => mark(reader, true), SLOW_MS);
  return (ok) => {
    clearTimeout(timer);
    mark(reader, !ok);
  };
}

/** The list is not on the screen any more. */
export const forgetReader = (reader) => mark(reader, false);

export const isAnyListLate = () => late.size > 0;
export function subscribeToFreshness(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
