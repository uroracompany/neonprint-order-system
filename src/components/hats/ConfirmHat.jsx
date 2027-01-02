// The invoice of an order with the role of Control de caja, for Administración: the same page, with its bar and its people.
// `order`, `invoice`: the ones that are open. The rest: as in QuoteInvoices. Mount it with the invoice's id as key.
import { useCallback, useEffect, useRef } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import { listInvoices } from "../../services/invoicesService";
import QuoteInvoices from "../quote/QuoteInvoices";
import BoardNote from "../workbench/BoardNote";
import BoardPage from "../workbench/orderboard/BoardPage";

export default function ConfirmHat({ order, invoice, header, bell, bar, ...page }) {
  const { id } = invoice;
  const read = useCallback(async () => {
    const { data, error } = await listInvoices({ id });
    return { data: data?.invoices?.[0] || null, error };
  }, [id]);
  const { data: open, failed, refresh } = useLatestRead(read, { name: "la factura" });
  // Another version of the invoice or of its order is read again, because what the order still lacks comes with it.
  const revision = `${invoice.version}/${order.updated_at}`;
  const readRevision = useRef(revision);
  useEffect(() => {
    if (readRevision.current === revision) return;
    readRevision.current = revision;
    void refresh();
  }, [refresh, revision]);

  if (failed) {
    return (
      <BoardPage header={{ ...header, notifications: bell }}>
        {bar}
        <div className="ob-root op"><BoardNote action={{ label: "Reintentar", onClick: refresh }}>No se pudo abrir la factura. Revisa tu conexión.</BoardNote></div>
      </BoardPage>
    );
  }
  return <QuoteInvoices isShown={false} open={open} isOpening={!open} header={{ page: header, bell }} bar={bar} isAdmin {...page} />;
}
