// A Semi-Administrador collects the invoice of an order whose Caja they have, with the page of that section. They do not give
// credit. `invoice`: the one of useOrderInvoices; `names`: { [id]: name }.
import { useInvoiceDetail } from "../../hooks/useOrderInvoices";
import QuoteInvoices from "../quote/QuoteInvoices";
import BoardNote from "../workbench/BoardNote";
import BoardPage from "../workbench/orderboard/BoardPage";

export default function CollectOrderInvoice({ order, invoice, names, userId, header, bell, onClose, onSaved, onMessage }) {
  const { invoice: detail, failed, retry } = useInvoiceDetail(invoice);
  if (failed) {
    return (
      <BoardPage header={{ ...header, notifications: bell }}>
        <div className="ob-root op"><BoardNote action={{ label: "Reintentar", onClick: retry }}>No se pudo abrir la factura. Revisa tu conexión.</BoardNote></div>
      </BoardPage>
    );
  }
  const open = detail && {
    ...detail,
    order: { ...order, seller_name: names[order.seller_id || order.created_by] },
    owner_name: names[detail.owner_id],
  };
  return (
    <QuoteInvoices
      isShown={false}
      open={open}
      isOpening={!open}
      userId={userId}
      header={{ page: header, bell }}
      canCredit={false}
      backLabel="Regresar a la orden"
      onClose={onClose}
      onSaved={onSaved}
      onMessage={onMessage}
    />
  );
}
