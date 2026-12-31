import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import QuoteInvoices from "../components/quote/QuoteInvoices";
import BoardToast from "../components/workbench/BoardToast";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import { useAuth } from "../hooks/useAuth";
import { useInvoiceAddress } from "../hooks/useInvoiceAddress";
import { useInvoiceList, useListedInvoice } from "../hooks/useInvoiceList";
import { forgetKeptState } from "../hooks/useKeptState";
import useNewOrderAssignments from "../hooks/useNewOrderAssignments";
import useNotifications from "../hooks/useNotifications";
import { useOrderPage } from "../hooks/useOrderPage";
import { useToast } from "../hooks/useToast";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { INVOICE_STATUS } from "../utils/invoiceRules";
import { INVOICE_LIST } from "../utils/invoiceView";
import { formatToday } from "../utils/serverTime";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";

const LOST_INVOICE = "No se pudo abrir la factura. Puede que ya no exista.";

/** Control de facturación (ADR 0022): the invoices that Diseño sends, before Caja collects them. */
export default function PageBilling() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const userId = user?.id;
  const [filters, setFilters] = useState({ ...INVOICE_LIST, category: "review" });
  const list = useInvoiceList(userId, filters.search);
  const address = useInvoiceAddress();
  const [toast, showToast] = useToast();
  const notif = useNotifications(userId);
  const newOrders = useNewOrderAssignments(userId, "billing");
  const see = (orderId) => {
    if (newOrders.pendingByOrder[orderId]) void newOrders.acknowledgeOrder(orderId);
  };

  const lose = () => showToast(LOST_INVOICE, "error");
  const listed = useListedInvoice(list, address.id, () => {
    lose();
    address.leave();
  });
  // The notices name the order; here it is opened by its invoice.
  const byOrder = useMemo(() => Object.fromEntries(list.all
    .filter((invoice) => invoice.status !== INVOICE_STATUS.VOID && invoice.order)
    .map((invoice) => [invoice.order_id, invoice])), [list.all]);
  const orders = useMemo(() => Object.values(byOrder).map((invoice) => ({ ...invoice.order, client_name: invoice.client_name })), [byOrder]);
  const order = useOrderPage({ orders, ready: list.loaded, onOpen: ({ id }) => see(id), onMissing: lose });
  const open = address.id ? listed : byOrder[order.id] || null;
  const isOpening = Boolean(address.id || order.id) && !open && !list.failed;

  const reload = async () => {
    if (!await list.refresh()) showToast("No se pudo actualizar. Revisa tu conexión.", "error");
  };
  const header = {
    title: "Control de facturación",
    person: profile?.name || "Control de facturación",
    dateLabel: formatToday(),
    onLogout: async () => {
      await signOut();
      forgetKeptState();
      navigate("/");
    },
  };
  const bell = (
    <BoardBell
      notif={notif}
      toasts={notif.toasts.filter((item) => !isConfirmedOnPage(item, userId))}
      orders={orders}
      onOpenOrder={(chosen) => order.open(chosen)}
    />
  );

  return (
    <div className="pd-root">
      <QuoteInvoices
        reviews
        list={list}
        filters={filters}
        onFiltersChange={setFilters}
        isShown
        covered={Boolean(open) || isOpening}
        open={open}
        isOpening={isOpening}
        userId={userId}
        header={{ list: { ...header, onRefresh: reload }, page: header, bell }}
        newOrders={newOrders.pendingByOrder}
        onOpen={(invoice) => {
          see(invoice.order_id);
          address.open(invoice.id);
        }}
        onClose={address.id ? address.close : order.close}
        onSaved={list.refresh}
        onMessage={showToast}
      />
      <BoardToast toast={toast} aside={Boolean(open)} />
    </div>
  );
}
