import { useCallback, useEffect, useRef, useState } from "react";

const DURATION = { success: 2500, withAction: 7000 };

// The short confirmation of a page (components/workbench/BoardToast). `showToast(message, type, { label, onClick })`. What went wrong
// stays until it is closed or something else is said: who pressed the button may be looking at something else.
export function useToast() {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);

  const showToast = useCallback((message, type = "success", action = null) => {
    clearTimeout(timerRef.current);
    const hide = () => setToast(null);
    const isError = type === "error";
    setToast({ message, type, close: isError ? hide : null, action: action && { label: action.label, onClick: () => { hide(); action.onClick(); } } });
    if (!isError) timerRef.current = setTimeout(hide, action ? DURATION.withAction : DURATION.success);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return [toast, showToast];
}
