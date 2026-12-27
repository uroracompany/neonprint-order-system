// The billing code of an invoice, for whoever collects it or corrects it. If another invoice already has it, it says which one:
// it can be right (one paper for two orders), so it does not stop anybody.
import { useEffect, useState } from "react";
import { findInvoiceWithCode } from "../../services/invoicesService";
import { MAX_BILLING_CODE } from "../../utils/invoiceRules";
import BoardNote from "../workbench/BoardNote";
import TextField from "../workbench/TextField";

const CHECK_DELAY_MS = 400;

function useInvoiceWithCode(code, invoiceId) {
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!code) return undefined;
    let current = true;
    const timer = setTimeout(async () => {
      const { data, error } = await findInvoiceWithCode(code, invoiceId);
      if (current && !error) setFound(data && { ...data, asked: code });
    }, CHECK_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [code, invoiceId]);
  return found?.asked === code ? found : null;
}

export default function BillingCodeField({ invoice, value, ...input }) {
  const code = value.trim();
  const other = useInvoiceWithCode(code === invoice.billing_code ? "" : code, invoice.id);
  return (
    <>
      <TextField label="Código de facturación" maxLength={MAX_BILLING_CODE} value={value} {...input} />
      {other && <BoardNote role="status">Ese código ya lo tiene la {other.code} de {other.client_name}. Compruébalo antes de seguir.</BoardNote>}
    </>
  );
}
