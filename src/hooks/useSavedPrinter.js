import { useState } from "react";

const KEY = "neonprint:production-printer";
export const ALL_PRINTERS = "all";

const read = () => {
  try {
    return window.localStorage.getItem(KEY) || ALL_PRINTERS;
  } catch {
    return ALL_PRINTERS;
  }
};

/**
 * The printer that this computer is connected to, whoever uses it: its work is what the board opens with. `ids`: the ones it can be;
 * in an area without a leader, its types of work.
 */
export function useSavedPrinter(ids) {
  const [saved, setSaved] = useState(read);
  const save = (printerId) => {
    setSaved(printerId);
    try {
      window.localStorage.setItem(KEY, printerId);
    } catch {
      // Without browser storage the choice still lasts while the page is open.
    }
  };
  return [ids.includes(saved) ? saved : ALL_PRINTERS, save];
}
