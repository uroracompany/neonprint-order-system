// Collects the invoice of an order from outside Caja, with the page of that section: a Semi-Administrador who has its Caja, who
// does not give credit, or Administración. `invoice`: the one of useOrderInvoices; `names`: { [id]: name }. The rest: as in QuoteInvoices.
import { useInvoiceDetail } from "../../hooks/useOrderInvoices";
import QuoteInvoices from "../quote/QuoteInvoices";
import BoardNote from "../workbench/BoardNote";
import BoardPage from "../workbench/orderboard/BoardPage";

export default function CollectOrderInvoice({ order, invoice, names, userId, header, bell, onClose, onSaved, onMessage, canCredit = false, canCorrect = false, backLabel = "Regresar a la orden", bar, people, onReturned }) {
  const { invoice: detail, failed, retry } = useInvoiceDetail(invoice);
  if (failed) {
    return (
      <BoardPage header={{ ...header, notifications: bell }}>
        {bar}
        <div className="ob-root op"><BoardNote action={{ label: "Reintentar", onClick: retry }}>No se pudo abrir la factura. Revisa tu conexión.</BoardNote></div>
      </BoardPage>
    );
  }
  const open = detail && {
    ...detail,
    order: { ...order, seller_name: names[order.seller_id || order.created_by] },
    owner_name: names[detail.owner_id],
    reviewing_by_name: names[detail.reviewing_by],
  };
  return (
    <QuoteInvoices
      isShown={false}
      open={open}
      isOpening={!open}
      userId={userId}
      header={{ page: header, bell }}
      canCredit={canCredit}
      canCorrect={canCorrect}
      backLabel={backLabel}
      bar={bar}
      people={people}
      onReturned={onReturned}
      onClose={onClose}
      onSaved={onSaved}
      onMessage={onMessage}
    />
  );
}
