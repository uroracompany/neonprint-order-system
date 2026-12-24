import { useCallback, useEffect, useRef, useState } from "react";

const DURATION = { success: 2500, error: 5000, withAction: 7000 };

// The short confirmation of a page (components/workbench/BoardToast). `showToast(message, type, { label, onClick })`.
export function useToast() {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);

  const showToast = useCallback((message, type = "success", action = null) => {
    clearTimeout(timerRef.current);
    const hide = () => setToast(null);
    setToast({ message, type, action: action && { label: action.label, onClick: () => { hide(); action.onClick(); } } });
    timerRef.current = setTimeout(hide, action ? DURATION.withAction : DURATION[type]);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return [toast, showToast];
}
