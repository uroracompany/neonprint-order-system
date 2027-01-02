import { useEffect } from "react";
import { takeInvoiceReview } from "../services/invoicesService";

// The database forgets it after ten minutes, in case the page was closed without saying so.
const REMIND_MS = 5 * 60 * 1000;

/** While an invoice is open, the others who share the list see who has it. It stops nobody, so a failure says nothing. */
export function useOpenInvoice(invoiceId) {
  useEffect(() => {
    if (!invoiceId) return undefined;
    const take = () => { void takeInvoiceReview(invoiceId, true); };
    take();
    const timer = setInterval(take, REMIND_MS);
    return () => {
      clearInterval(timer);
      void takeInvoiceReview(invoiceId, false);
    };
  }, [invoiceId]);
}
