import { useState } from "react";

/** How many times a number has gone up while it is on screen. It starts to count when the first number is known. */
export function useRises(value) {
  const [seen, setSeen] = useState({ value, rises: 0 });
  if (seen.value === value) return seen.rises;
  const rose = typeof value === "number" && typeof seen.value === "number" && value > seen.value;
  const next = { value, rises: seen.rises + (rose ? 1 : 0) };
  setSeen(next);
  return next.rises;
}
