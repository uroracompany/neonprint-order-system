import { useState } from "react";

const VIEW_MODES = ["cards", "table"];
const DEFAULT_VIEW_MODE = "table";

// Another name than when the lists opened in cards, so that everybody starts in the table once.
const storageKey = (screen, userId) => (userId ? `neonprint:list-view:${screen}:${userId}` : "");

const readViewMode = (key) => {
  try {
    const saved = key && window.localStorage.getItem(key);
    return VIEW_MODES.includes(saved) ? saved : DEFAULT_VIEW_MODE;
  } catch {
    return DEFAULT_VIEW_MODE;
  }
};

// Cards or table: opens in the table, and then with the view this user last chose on this screen, in this browser.
export function useSavedViewMode(screen, userId) {
  const key = storageKey(screen, userId);
  const [view, setView] = useState(() => ({ key, mode: readViewMode(key) }));

  // Another user signed in: their own choice applies from this same render.
  const current = view.key === key ? view : { key, mode: readViewMode(key) };
  if (current !== view) setView(current);

  const setViewMode = (mode) => {
    setView({ key, mode });
    try {
      if (key) window.localStorage.setItem(key, mode);
    } catch {
      // Without browser storage the choice still lasts while the screen is open.
    }
  };

  return [current.mode, setViewMode];
}
