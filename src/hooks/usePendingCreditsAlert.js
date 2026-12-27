import { useEffect, useState } from "react";
import { acknowledgePendingAlert, isPendingAlertDue } from "../services/quoteCreditsService";

/**
 * The notice of what is still to be collected. The server says when it is time, and it comes back while there are invoices.
 * `acknowledge()` answers whether it could be saved.
 */
export function usePendingCreditsAlert(userId, hasPending) {
  const [isDue, setIsDue] = useState(false);
  useEffect(() => {
    if (!userId || !hasPending) return undefined;
    let current = true;
    isPendingAlertDue().then(({ data, error }) => {
      if (error) console.warn("No se pudo consultar el aviso de créditos pendientes:", error.message || error);
      if (current) setIsDue(!error && data === true);
    });
    return () => {
      current = false;
      setIsDue(false);
    };
  }, [hasPending, userId]);

  const acknowledge = async () => {
    const { error } = await acknowledgePendingAlert();
    if (!error) setIsDue(false);
    return !error;
  };
  return { isDue, acknowledge };
}
